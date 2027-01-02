/* Audit Track A: Binance/Bybit/OKX parsing + fallback checks for
 * assets/api.js using recorded-shape fixtures (Binance/Bybit are geo-blocked
 * from this VM: 451/403, so their parsers can only be mock-verified here).
 * global.fetch is stubbed per scenario; requested URLs are captured so
 * symbol mapping / endpoint / parameter choices are observed directly.
 * Prints JSON: each check records observed values; "finding" marks where
 * observed behaviour differs from the documented/correct contract. */
"use strict";
const path = require("path");
const API = require(path.join(__dirname, "..", "..", "assets", "api.js"));
const I = API._internals;

const checks = [];
function record(name, observed, finding) {
  checks.push(finding ? { name, observed, finding } : { name, observed });
}
const resp = (body, status = 200) => ({
  ok: status >= 200 && status < 300, status,
  json: async () => body
});
let urls = [];
function stubFetch(handler) {
  urls = [];
  global.fetch = async url => {
    urls.push(String(url));
    const r = handler(String(url));
    if (r instanceof Error) throw r;
    return r;
  };
}
const failAll = () => resp({ msg: "blocked" }, 451);

/* ---- pure normalizers / symbol mapping ---- */
record("binanceKline_fields", I.binanceKline(
  [1700000000000, "100", "110", "90", "105", "12.5", 1700003599999,
   "1312.5", 42, "7.5", "787.5", "0"]));
record("bybitKline_fields", I.bybitKline(
  ["1700000000000", "100", "110", "90", "105", "12.5", "1312.5"]));
record("okxKline_spot", I.okxKline(
  ["1700000000000", "100", "110", "90", "105", "12.5", "1312.5", "1312.5", "1"], "spot"));
record("okxKline_futures", I.okxKline(
  ["1700000000000", "100", "110", "90", "105", "1250", "12.5", "1312.5", "1"], "futures"));
record("okxInst_mapping", {
  btc_spot: I.okxInst("BTCUSDT", "spot"),
  btc_futures: I.okxInst("BTCUSDT", "futures"),
  pepe1000_futures: I.okxInst("1000PEPEUSDT", "futures")
}, "1000PEPEUSDT maps to OKX instId 1000PEPE-USDT-SWAP, which does not exist " +
   "on OKX (the swap is PEPE-USDT-SWAP; live symbols('futures') via OKX " +
   "returns PEPEUSDT and no 1000PEPEUSDT). Any 1000x-prefixed Binance/Bybit " +
   "symbol therefore fails on the OKX leg of every fallback chain.");
record("bar_maps", { OKX_BAR: I.OKX_BAR, BYBIT_INTERVAL: I.BYBIT_INTERVAL });
record("aggregateKlines_3d_grouping", I.aggregateKlines([
  { time: 0, open: 1, high: 3, low: 1, close: 2, volume: 10, quoteVolume: 20, trades: 5, takerBuy: 6 },
  { time: 86400000, open: 2, high: 4, low: 2, close: 3, volume: 10, quoteVolume: 30, trades: 5, takerBuy: 4 },
  { time: 172800000, open: 3, high: 5, low: 3, close: 4, volume: 10, quoteVolume: 40, trades: 5, takerBuy: null }
], 259200000));

(async () => {
  /* ---- klines: venue order, taker-buy, pagination ---- */
  stubFetch(url => url.includes("api.binance.com")
    ? resp([[1700000000000, "100", "110", "90", "105", "12.5", 0, "1312.5", 42, "7.5", "0", "0"]])
    : failAll());
  let k = await API.klines("BTCUSDT", "1h", 1, { market: "spot", noCache: true });
  record("klines_binance_first", { source: k.source, candle: k[0], urls });

  stubFetch(url => {
    if (url.includes("binance")) return failAll();
    if (url.includes("bybit")) return resp({ retCode: 0, result: { list: [
      ["1700003600000", "105", "115", "95", "110", "10", "1100"],
      ["1700000000000", "100", "110", "90", "105", "12.5", "1312.5"]] } });
    return failAll();
  });
  k = await API.klines("BTCUSDT", "1h", 2, { market: "futures", noCache: true });
  record("klines_bybit_fallback_reversed_to_asc",
    { source: k.source, times: k.map(c => c.time), takerBuy: k.map(c => c.takerBuy), urls });

  /* OKX pagination past the 300 cap: mock serves pages by `after`. */
  const H = 3600000, T0 = 1700000000000;
  stubFetch(url => {
    if (!url.includes("okx.com")) return failAll();
    const u = new URL(url);
    const limit = +u.searchParams.get("limit");
    const after = u.searchParams.get("after");
    const endIdx = after === null ? 999 : Math.floor((+after - T0) / H);
    const rows = [];
    for (let i = endIdx; i > endIdx - limit && i >= 0; i--)
      rows.push([String(T0 + i * H), "100", "110", "90", "105",
                 "1250", "12.5", "1312.5", "1"]);
    return resp({ code: "0", data: rows });
  });
  k = await API.klines("BTCUSDT", "1h", 350, { market: "futures", noCache: true });
  record("klines_okx_pagination_350", {
    source: k.source, n: k.length,
    first_time: k[0].time, last_time: k[k.length - 1].time,
    duplicates: k.length - new Set(k.map(c => c.time)).size,
    requests: urls.filter(u => u.includes("okx")).length,
    okx_urls: urls.filter(u => u.includes("okx"))
  });

  /* Bybit 3d aggregation from 1d */
  stubFetch(url => {
    if (url.includes("binance")) return failAll();
    if (url.includes("bybit")) {
      const list = [];
      for (let i = 8; i >= 0; i--)
        list.push([String(i * 86400000), "100", "110", "90", "105", "10", "1000"]);
      return resp({ retCode: 0, result: { list } });
    }
    return failAll();
  });
  k = await API.klines("BTCUSDT", "3d", 3, { market: "futures", noCache: true });
  record("klines_bybit_3d_aggregated", {
    source: k.source, n: k.length,
    times: k.map(c => c.time), volumes: k.map(c => c.volume), urls
  });

  /* Malformed payloads fall through; all-fail => labeled demo */
  stubFetch(url => url.includes("binance") ? resp({ code: -1121, msg: "Invalid symbol" })
    : url.includes("bybit") ? resp({ retCode: 10001, retMsg: "params error" })
    : resp({ code: "51001", msg: "Instrument ID does not exist" }));
  k = await API.klines("NOPEUSDT", "1h", 5, { market: "spot", noCache: true });
  record("klines_all_venues_error_demo", { source: k.source, n: k.length });

  /* ---- ticker24 per venue ---- */
  const okxSpotTicker = { code: "0", data: [{
    instId: "BTC-USDT", last: "47000", open24h: "49000", high24h: "49500",
    low24h: "46000", vol24h: "8190.84",       /* base qty (BTC) */
    volCcy24h: "386953760.25",                /* quote qty (USDT) for spot */
    ts: "1700000000000" }] };
  stubFetch(url => url.includes("okx.com") ? resp(okxSpotTicker) : failAll());
  let t = await API.ticker24("BTCUSDT", "spot");
  record("ticker24_okx_spot", t,
    "BUG: volume=386953760.25 is the USDT quote volume (volCcy24h) labelled " +
    "as base volume, and quoteVolume=volume*last=1.819e13 instead of " +
    "386953760.25. For OKX spot volCcy24h is already quote currency; the " +
    "code treats it as base qty (true only for swaps). Same bug in " +
    "allTickers24 spot. Live-confirmed 2027-01-02 (quoteVolume 1.822e13).");

  const okxSwapTicker = { code: "0", data: [{
    instId: "BTC-USDT-SWAP", last: "47000", open24h: "49000",
    high24h: "49500", low24h: "46000", vol24h: "14617857.79", /* contracts */
    volCcy24h: "146178.5779",                                  /* base BTC */
    ts: "1700000000000" }] };
  stubFetch(url => url.includes("okx.com") ? resp(okxSwapTicker) : failAll());
  t = await API.ticker24("BTCUSDT", "futures");
  record("ticker24_okx_futures", t,
    "Futures leg is unit-correct (volume=base BTC) but quoteVolume is " +
    "approximated as base*last, not the venue turnover.");

  stubFetch(url => url.includes("bybit") ? resp({ retCode: 0, result: { list: [{
    symbol: "BTCUSDT", lastPrice: "47000", prevPrice24h: "49000",
    price24hPcnt: "-0.0408", turnover24h: "6800000000", volume24h: "146000",
    highPrice24h: "49500", lowPrice24h: "46000" }] } }) : failAll());
  t = await API.ticker24("BTCUSDT", "futures");
  record("ticker24_bybit", t);

  stubFetch(url => url.includes("binance") ? resp({
    symbol: "BTCUSDT", lastPrice: "47000", openPrice: "49000",
    priceChangePercent: "-4.08", quoteVolume: "6800000000",
    volume: "146000", highPrice: "49500", lowPrice: "46000" }) : failAll());
  t = await API.ticker24("BTCUSDT", "spot");
  record("ticker24_binance", t);

  /* ---- depth per venue: qty units ---- */
  stubFetch(url => url.includes("okx.com") ? resp({ code: "0", data: [{
    bids: [["46999.9", "1166.24", "0", "26"]],
    asks: [["47000.0", "26.61", "0", "4"]] }] }) : failAll());
  let d = await API.depth("BTCUSDT", 50, "futures");
  record("depth_okx_futures", d,
    "BUG (unit): OKX swap book size is contracts (1166.24 contracts = " +
    "11.6624 BTC at ctVal 0.01) returned unconverted, while Binance/Bybit " +
    "depth qty is base asset and heroFeed converts via ctVal. Any consumer " +
    "summing depth() futures qty across venues mixes units 100x for BTC.");
  stubFetch(url => url.includes("okx.com") ? resp({ code: "0", data: [{
    bids: [["46999.9", "0.216742", "0", "2"]],
    asks: [["47000.0", "0.4922649", "0", "11"]] }] }) : failAll());
  d = await API.depth("BTCUSDT", 50, "spot");
  record("depth_okx_spot", d);

  /* depth(): no sorting/filtering/dedup of venue levels */
  stubFetch(url => url.includes("binance") ? resp({
    bids: [["99", "1"], ["100", "2"], ["100", "3"], ["98", "0"]],
    asks: [["102", "1"], ["101", "1"]] }) : failAll());
  d = await API.depth("BTCUSDT", 50, "spot");
  record("depth_unsorted_duplicate_zero", d,
    "depth() trusts venue order: bestBid is bids[0] (99) even though a 100 " +
    "bid exists; duplicates and zero-qty levels pass through; spread is " +
    "computed from the unsorted tops (102-99=3, not 101-100=1). Real " +
    "venues return sorted books, so this is robustness, not live error.");

  /* ---- aggTrades per venue: side + qty units ---- */
  stubFetch(url => url.includes("okx.com") ? resp({ code: "0", data: [
    { px: "47000", sz: "2.42", side: "buy", ts: "1700000002000" },
    { px: "46999", sz: "0.10", side: "sell", ts: "1700000001000" }] }) : failAll());
  let tr = await API.aggTrades("BTCUSDT", 100, { market: "futures" });
  record("aggTrades_okx_futures", { source: tr.source, trades: [...tr], urls },
    "BUG (unit): qty is OKX contract size (2.42 contracts = 0.0242 BTC), " +
    "not base qty. cvdFromTrades USD mode (price*qty) and whale USD " +
    "thresholds overstate OKX-futures flow by 1/ctVal (100x for BTC). " +
    "Side mapping itself is correct (taker sell => isBuyerMaker true) " +
    "and output is reversed to ascending time.");
  stubFetch(url => url.includes("bybit") ? resp({ retCode: 0, result: { list: [
    { price: "47000", size: "0.5", side: "Buy", time: "1700000002000" },
    { price: "46999", size: "0.25", side: "Sell", time: "1700000001000" }] } }) : failAll());
  tr = await API.aggTrades("BTCUSDT", 100, { market: "futures" });
  record("aggTrades_bybit", { source: tr.source, trades: [...tr] });
  stubFetch(url => url.includes("binance") ? resp([
    { a: 1, p: "46999", q: "0.25", T: 1700000001000, m: true },
    { a: 2, p: "47000", q: "0.5", T: 1700000002000, m: false }]) : failAll());
  tr = await API.aggTrades("BTCUSDT", 100, { market: "futures" });
  record("aggTrades_binance", { source: tr.source, trades: [...tr] });

  /* aggTradesRange: Binance window paging + strict filtering (mock) */
  stubFetch(url => {
    if (!url.includes("binance")) return failAll();
    const u = new URL(url);
    const start = +(u.searchParams.get("startTime") || 0);
    const rows = [];
    for (let i = 0; i < 3; i++)
      rows.push({ a: start + i, p: "100", q: "1",
                  T: start + i * 60000, m: i % 2 === 0 });
    return resp(rows);
  });
  const range = await API.aggTradesRange("BTCUSDT", 1700000000000,
    1700000000000 + 2 * 3600000, { market: "futures", maxTrades: 20000 });
  record("aggTradesRange_binance_windows", {
    source: range.source, n: range.length, complete: range.complete,
    times: range.map(x => x.time), urls });

  /* ---- funding / OI / futuresMeta ---- */
  stubFetch(url => url.includes("okx.com") ? resp({ code: "0", data: [{
    instId: "BTC-USDT-SWAP", fundingRate: "0.0000216",
    fundingTime: "1798934400000",      /* upcoming settlement */
    nextFundingTime: "1798963200000",  /* the one after */
    prevFundingTime: "1798905600000" }] }) : failAll());
  record("fundingRate_okx", await API.fundingRate("BTCUSDT"),
    "BUG: returns nextFundingTime (1798963200000) as the next funding " +
    "time; OKX's upcoming settlement is fundingTime (1798934400000), so " +
    "the displayed countdown is one interval (8h for BTC) late. " +
    "Live-confirmed 2027-01-02T16:05Z: API returned 1798963200000 " +
    "(2027-01-03T08:00Z) when the upcoming settlement was " +
    "2027-01-03T00:00Z. Binance/Bybit legs use their nextFundingTime, " +
    "which is the upcoming settlement — inconsistent across venues.");
  stubFetch(url => url.includes("okx.com") ? resp({ code: "0", data: [{
    instId: "BTC-USDT-SWAP", oi: "3360409.26", oiCcy: "33604.09",
    oiUsd: "1578629539.30" }] }) : failAll());
  record("openInterest_okx", await API.openInterestInfo("BTCUSDT"));
  stubFetch(url => url.includes("bybit") ? resp({ retCode: 0, result: { list: [{
    symbol: "BTCUSDT", fundingRate: "0.0001", nextFundingTime: "1798934400000",
    markPrice: "46950", indexPrice: "46960", openInterest: "33500",
    openInterestValue: "1574000000", lastPrice: "46955" }] } }) : failAll());
  record("fundingRate_bybit", await API.fundingRate("BTCUSDT"));
  record("openInterest_bybit", await API.openInterestInfo("BTCUSDT"));

  stubFetch(url => url.includes("okx.com") ? resp({ code: "0", data: [
    { instId: "BTC-USDT-SWAP", markPx: "46950.4" },
    { instId: "ETH-USDT-SWAP", markPx: "1500" }] }) : failAll());
  const meta = await API.futuresMeta({ noCache: true });
  record("futuresMeta_okx", { source: meta.source, rows: [...meta] },
    "OKX leg leaves lastFundingRate/nextFundingTime/indexPrice null for " +
    "every symbol (documented). Downstream tools.js renders " +
    "(+null*100).toFixed(4)+'%' = '0.0000%' funding instead of an " +
    "unavailable marker when this leg serves (live: 556/556 null).");

  /* ---- heroFeed: crossed book, empty side, duplicates, OKX ctVal ---- */
  API.clearCache();
  stubFetch(url => {
    if (url.includes("bybit") && url.includes("tickers"))
      return resp({ retCode: 0, result: { list: [{
        lastPrice: "100", price24hPcnt: "0.01", fundingRate: "0.0001",
        openInterestValue: "1000000", turnover24h: "5000000" }], time: 1700000000000 } });
    if (url.includes("bybit") && url.includes("orderbook"))
      return resp({ retCode: 0, result: {
        b: [["101", "2"], ["100", "1"], ["100", "3"]],
        a: [["100.5", "4"], ["102", "1"]], ts: 1700000000000 } });
    return failAll();
  });
  let hero = await API.heroFeed("BTCUSDT");
  record("hero_bybit_crossed_duplicate_book", {
    venue: hero.venue, bestBid: hero.bestBid, bestAsk: hero.bestAsk,
    mid: hero.mid, spread: hero.spread, spreadPct: hero.spreadPct,
    bids: hero.bids, bidQty: hero.bidQty, bidPct: hero.bidPct },
    "Crossed book (bid 101 > ask 100.5) is accepted: spread=-0.5. " +
    "Duplicate 100 bids are not merged (two levels), though bidQty sums " +
    "them correctly. normLevels sorts and filters qty>0 but never " +
    "validates bid<ask.");

  API.clearCache();
  stubFetch(url => {
    if (url.includes("bybit") && url.includes("tickers"))
      return resp({ retCode: 0, result: { list: [{
        lastPrice: "100", price24hPcnt: "0", fundingRate: "0",
        openInterestValue: "1", turnover24h: "1" }] } });
    if (url.includes("bybit") && url.includes("orderbook"))
      return resp({ retCode: 0, result: { b: [["99", "1"]], a: [] } });
    if (url.includes("okx.com") && url.includes("market/ticker"))
      return resp({ code: "0", data: [{ last: "100", open24h: "99",
        volCcy24h: "1000", ts: "1700000000000" }] });
    if (url.includes("okx.com") && url.includes("market/books"))
      return resp({ code: "0", data: [{ bids: [["99.9", "200"]],
        asks: [["100.1", "300"]] }] });
    if (url.includes("okx.com") && url.includes("instruments"))
      return resp({ code: "0", data: [{ ctVal: "0.01", ctValCcy: "BTC" }] });
    if (url.includes("okx.com")) return resp({ code: "0", data: [] });
    return failAll();
  });
  hero = await API.heroFeed("BTCUSDT");
  record("hero_empty_ask_falls_to_okx_ctval", {
    venue: hero.venue, bids: hero.bids, asks: hero.asks,
    bidQty: hero.bidQty, qtyUnit: hero.qtyUnit, spread: hero.spread },
    "Empty ask side correctly rejects the Bybit hero payload and falls " +
    "through to OKX; contract sizes converted by ctVal (200 -> 2 BTC).");

  /* hero OKX ctVal == 1: quantities are base qty but labelled contracts */
  API.clearCache();
  stubFetch(url => {
    if (url.includes("bybit")) return failAll();
    if (url.includes("okx.com") && url.includes("market/ticker"))
      return resp({ code: "0", data: [{ last: "57", open24h: "56",
        volCcy24h: "1000000", ts: "1700000000000" }] });
    if (url.includes("okx.com") && url.includes("market/books"))
      return resp({ code: "0", data: [{ bids: [["56.9", "200"]],
        asks: [["57.1", "300"]] }] });
    if (url.includes("okx.com") && url.includes("instruments"))
      return resp({ code: "0", data: [{ ctVal: "1", ctValCcy: "SOL" }] });
    if (url.includes("okx.com")) return resp({ code: "0", data: [] });
    return failAll();
  });
  hero = await API.heroFeed("SOLUSDT");
  record("hero_okx_ctval_1_qtyunit", {
    venue: hero.venue, bids: hero.bids, bidQty: hero.bidQty,
    qtyUnit: hero.qtyUnit },
    "qtyUnit is derived from scale!==1, so when ctVal==1 (340 of 556 " +
    "live OKX USDT swaps on 2027-01-02, incl. SOL) base quantities are " +
    "mislabelled 'contracts'. Numbers are right; the unit label is not. " +
    "Conversely a first poll that misses the 350ms ctVal grace reports " +
    "true contracts for BTC, then flips to base next poll (bidQty x0.01) " +
    "with only qtyUnit signalling the change.");

  /* ---- all venues down: demo vs unavailable inconsistency ---- */
  API.clearCache();
  stubFetch(() => failAll());
  const demoK = await API.klines("BTCUSDT", "1h", 5, { noCache: true });
  const demoT = await API.ticker24("ETHUSDT", "spot");
  const demoD = await API.depth("BTCUSDT", 5, "spot");
  const demoTr = await API.aggTrades("BTCUSDT", 5, { market: "spot" });
  const noFund = await API.fundingRate("BTCUSDT");
  const demoOi = await API.openInterestInfo("BTCUSDT");
  const demoHero = await API.heroFeed("SOLUSDT");
  record("all_venues_down", {
    klines_source: demoK.source, ticker_source: demoT.source,
    depth_source: demoD.source, trades_source: demoTr.source,
    funding: noFund, openInterest: demoOi,
    hero: { venue: demoHero.venue, demo: demoHero.demo,
            fundingRate: demoHero.fundingRate,
            openInterest: demoHero.openInterest }
  }, "Inconsistent honesty: fundingRate returns source 'unavailable' with " +
     "nulls, but openInterestInfo invents a demo number (12000-102000 " +
     "hash range) labelled only via .source='demo'; openInterest() returns " +
     "the bare number, dropping the label, and tools.js multiplies it by " +
     "price for a USD OI KPI.");

  console.log(JSON.stringify({ generated_at_utc: new Date().toISOString(),
    checks }, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
