/* Data-layer v4.1 tests: heroFeed / tickerStrip / aggregatedDepth
   stabilization. Mocked fetch only — no network. Run:
   node tests/data-layer.test.js */
const A = require("../assets/api.js");
const X = require("../assets/exchanges.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-9) => a !== null && a !== undefined && Math.abs(a - b) <= eps;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- mock fetch harness ---------- */
let calls = [];
let routes = []; /* [{match: substring|fn(url), reply: payload|fn(url)->payload|{status,body}|"hang"|Error}] */
function mockFetch(newRoutes) {
  calls = []; routes = newRoutes;
  global.fetch = async (url) => {
    calls.push(String(url));
    for (const r of routes) {
      const hit = typeof r.match === "function" ? r.match(String(url)) : String(url).includes(r.match);
      if (!hit) continue;
      const out = typeof r.reply === "function" ? r.reply(String(url)) : r.reply;
      if (out === "hang") return new Promise(() => {}); /* never settles, ignores abort */
      if (out instanceof Error) throw out;
      if (out && out.__status) return { ok: false, status: out.__status, json: async () => out.body || {} };
      return { ok: true, status: 200, json: async () => out };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}
const called = sub => calls.filter(u => u.includes(sub)).length;
const reset = () => { A.clearCache(); A.setForceDemo(false); X.clearLastGood(); };

/* ---------- venue payload fixtures ---------- */
const bybitTicker = {
  retCode: 0, retMsg: "OK",
  result: { category: "linear", time: 1735689600000, list: [{
    symbol: "BTCUSDT", lastPrice: "100000.25", price24hPcnt: "0.0123",
    fundingRate: "0.0001", openInterest: "50000", openInterestValue: "5000125000",
    turnover24h: "123456789.5", volume24h: "1234.5",
    bid1Price: "99999.5", ask1Price: "100000.5",
    highPrice24h: "101000", lowPrice24h: "98000", prevPrice24h: "98784.1"
  }] }
};
/* 60 bid levels (must cap at 50): prices 99999.5, 99998.5, ... qty 1 each.
   Asks: 3 levels qty 2,3,5 at 100000.5/100001.5/100002.5. */
const bybitBook = {
  retCode: 0, retMsg: "OK",
  result: {
    s: "BTCUSDT", ts: 1735689600000,
    b: Array.from({ length: 60 }, (_, i) => [String(99999.5 - i), "1"]),
    a: [["100000.5", "2"], ["100001.5", "3"], ["100002.5", "5"]]
  }
};
const okxTicker = { code: "0", data: [{
  instId: "BTC-USDT-SWAP", last: "100010.5", open24h: "99000",
  bidPx: "100010", askPx: "100011", volCcy24h: "2000", vol24h: "200000",
  high24h: "101000", low24h: "98000", ts: "1735689600000"
}] };
/* OKX book qty is CONTRACTS; ctVal 0.01 BTC -> bids 100+300 contracts = 4 BTC,
   asks 100 contracts = 1 BTC. bidPct = 80. */
const okxBook = { code: "0", data: [{
  bids: [["100010", "100", "0", "1"], ["100009", "300", "0", "1"]],
  asks: [["100011", "100", "0", "1"]], ts: "1735689600000"
}] };
const okxFunding = { code: "0", data: [{ instId: "BTC-USDT-SWAP", fundingRate: "0.0002", nextFundingTime: "1735718400000" }] };
const okxOi = { code: "0", data: [{ instId: "BTC-USDT-SWAP", oi: "6000000", oiCcy: "60000", oiUsd: "6000630000" }] };
const okxInst = { code: "0", data: [{ instId: "BTC-USDT-SWAP", ctVal: "0.01", ctValCcy: "BTC" }] };
const binTicker = {
  symbol: "BTCUSDT", lastPrice: "99990.75", priceChangePercent: "-0.456",
  quoteVolume: "987654321", volume: "9876", bidPrice: "99990", askPrice: "99991",
  openPrice: "100448", highPrice: "101000", lowPrice: "98000", closeTime: 1735689600000
};
const binBook = { lastUpdateId: 1, bids: [["99990", "1.5"], ["99989", "0.5"]], asks: [["99991", "1"]] };
const binPrem = { symbol: "BTCUSDT", markPrice: "99991", indexPrice: "99985", lastFundingRate: "0.00005", nextFundingTime: 1735718400000 };
const binOi = { symbol: "BTCUSDT", openInterest: "40000", time: 1735689600000 };

const okxRoutes = [
  { match: "okx.com/api/v5/market/ticker?", reply: okxTicker },
  { match: "okx.com/api/v5/market/books", reply: okxBook },
  { match: "okx.com/api/v5/public/funding-rate", reply: okxFunding },
  { match: "okx.com/api/v5/public/open-interest", reply: okxOi },
  { match: "okx.com/api/v5/public/instruments", reply: okxInst }
];
const bybitRoutes = [
  { match: "bybit.com/v5/market/tickers", reply: bybitTicker },
  { match: "bybit.com/v5/market/orderbook", reply: bybitBook }
];
const binRoutes = [
  { match: "fapi.binance.com/fapi/v1/ticker/24hr", reply: binTicker },
  { match: "fapi.binance.com/fapi/v1/depth", reply: binBook },
  { match: "fapi.binance.com/fapi/v1/premiumIndex", reply: binPrem },
  { match: "fapi.binance.com/fapi/v1/openInterest", reply: binOi }
];
const failAll = [
  { match: "bybit.com", reply: { __status: 403, body: {} } },
  { match: "okx.com", reply: new Error("network down") },
  { match: "binance.com", reply: { __status: 451, body: {} } }
];

(async () => {
  /* ---------- exports intact ---------- */
  for (const fn of ["klines", "depth", "aggTrades", "aggTradesRange", "ticker24",
    "allTickers24", "futuresMeta", "fundingRate", "openInterest", "openInterestInfo",
    "symbols", "marketCaps", "marketCapFor", "rollingChange", "rollingChanges",
    "isDemo", "onDemoChange", "sources", "setForceDemo", "clearCache",
    "heroFeed", "tickerStrip"])
    ok("FFT_API." + fn + " exists", typeof A[fn] === "function");
  for (const fn of ["aggregatedDepth", "whaleTrades", "whaleBubbles", "liquidations",
    "lastWhaleVenue", "clearLastGood"])
    ok("FFT_EXCHANGES." + fn + " exists", typeof X[fn] === "function");

  /* ---------- 1. Bybit first success + normalization math ---------- */
  reset();
  mockFetch([...bybitRoutes, ...okxRoutes, ...binRoutes]);
  let h = await A.heroFeed("BTCUSDT");
  ok("hero venue bybit", h.venue === "bybit" && h.source === "bybit");
  ok("hero demo/stale flags", h.demo === false && h.stale === false && h.ageMs === 0);
  ok("hero lastPrice full precision", h.lastPrice === 100000.25);
  ok("hero pct fraction->percent", near(h.priceChangePercent, 1.23, 1e-12));
  ok("hero funding fraction kept", h.fundingRate === 0.0001);
  ok("hero OI USD (openInterestValue)", h.openInterest === 5000125000);
  ok("hero volume24h USD (turnover24h)", h.volume24h === 123456789.5);
  ok("hero bids capped top50 best-first", h.bids.length === 50 && h.bids[0][0] === 99999.5 && h.bids[49][0] === 99950.5);
  ok("hero spread from book tops", near(h.spread, 1.0, 1e-12) && h.bestBid === 99999.5 && h.bestAsk === 100000.5);
  ok("hero bidQty/askQty sums", h.bidQty === 50 && h.askQty === 10);
  ok("hero bidPct 0-100", near(h.bidPct, 50 / 60 * 100, 1e-12) && near(h.askPct, 10 / 60 * 100, 1e-12));
  ok("hero qtyUnit base", h.qtyUnit === "base");
  ok("first success wins: OKX/Binance never called",
    called("okx.com") === 0 && called("binance.com") === 0);

  /* ---------- 2. fallback order Bybit(403) -> OKX, Binance untouched ---------- */
  reset();
  mockFetch([{ match: "bybit.com", reply: { __status: 403, body: {} } }, ...okxRoutes, ...binRoutes]);
  h = await A.heroFeed("BTCUSDT");
  ok("fallback lands on okx", h.venue === "okx" && h.demo === false);
  ok("bybit tried before okx", calls.findIndex(u => u.includes("bybit.com")) <
    calls.findIndex(u => u.includes("okx.com")));
  ok("binance not called after okx success", called("binance.com") === 0);
  ok("okx pct from open24h", near(h.priceChangePercent, (100010.5 / 99000 - 1) * 100, 1e-12));
  ok("okx funding aux", h.fundingRate === 0.0002);
  ok("okx OI USD (oiUsd)", h.openInterest === 6000630000);
  ok("okx volume USD = volCcy24h*last", near(h.volume24h, 2000 * 100010.5, 1e-6));
  ok("okx contracts->base via ctVal", near(h.bidQty, 4, 1e-12) && near(h.askQty, 1, 1e-12) && h.qtyUnit === "base");
  ok("okx bidPct", near(h.bidPct, 80, 1e-12));
  ok("okx spread", h.spread === 1);

  /* stickiness: next poll tries OKX first, Bybit (geo-blocked) skipped */
  mockFetch([{ match: "bybit.com", reply: { __status: 403, body: {} } }, ...okxRoutes, ...binRoutes]);
  h = await A.heroFeed("BTCUSDT");
  ok("sticky venue: okx first, bybit not retried", h.venue === "okx" && called("bybit.com") === 0);

  /* ---------- 3. Binance path (Bybit+OKX down) ---------- */
  reset();
  mockFetch([
    { match: "bybit.com", reply: new Error("down") },
    { match: "okx.com", reply: { __status: 500, body: {} } },
    ...binRoutes
  ]);
  h = await A.heroFeed("BTCUSDT");
  ok("fallback lands on binance", h.venue === "binance");
  ok("binance pct passthrough", h.priceChangePercent === -0.456);
  ok("binance funding from premiumIndex", h.fundingRate === 0.00005);
  ok("binance OI base->USD", near(h.openInterest, 40000 * 99990.75, 1e-6));
  ok("binance volume quoteVolume", h.volume24h === 987654321);
  ok("binance bidPct", near(h.bidPct, 2 / 3 * 100, 1e-12));

  /* aux failure degrades to null, hero still succeeds */
  reset();
  mockFetch([
    { match: "bybit.com", reply: new Error("down") },
    { match: "okx.com/api/v5/public/", reply: new Error("aux down") },
    ...okxRoutes
  ]);
  h = await A.heroFeed("BTCUSDT");
  ok("okx aux down: hero ok, funding/OI null",
    h.venue === "okx" && h.fundingRate === null && h.openInterest === null);
  ok("okx ctVal unknown: qtyUnit contracts, bidPct still right",
    h.qtyUnit === "contracts" && near(h.bidPct, 80, 1e-12));

  /* ---------- 4. timeout: hanging Bybit -> OKX within budget ---------- */
  reset();
  mockFetch([{ match: "bybit.com", reply: "hang" }, ...okxRoutes]);
  const t0 = Date.now();
  h = await A.heroFeed("BTCUSDT", { timeoutMs: 60 });
  const elapsed = Date.now() - t0;
  ok("hanging venue times out, falls through", h.venue === "okx");
  ok("timeout budget respected (<1500ms)", elapsed < 1500);

  /* ---------- 5. last-good stale, then demo only if never succeeded ---------- */
  reset();
  mockFetch([...bybitRoutes]);
  const good = await A.heroFeed("BTCUSDT");
  mockFetch(failAll);
  h = await A.heroFeed("BTCUSDT", { timeoutMs: 100 });
  ok("transient failure -> last-good stale, not demo",
    h.stale === true && h.demo === false && h.venue === "bybit" &&
    h.lastPrice === good.lastPrice && h.ageMs >= 0 && h.bidPct === good.bidPct);
  ok("stale copy does not mutate cached good", good.stale === false);

  reset();
  mockFetch(failAll);
  h = await A.heroFeed("BTCUSDT", { timeoutMs: 100 });
  ok("never succeeded -> demo labeled", h.demo === true && h.venue === "demo" && h.stale === false);
  ok("demo hero coherent fields", h.lastPrice > 0 && h.bids.length === 50 &&
    h.fundingRate === null && h.openInterest === null && near(h.bidPct + h.askPct, 100, 1e-9));

  A.setForceDemo(true);
  mockFetch([...bybitRoutes]);
  h = await A.heroFeed("BTCUSDT");
  ok("forceDemo hero is demo, no fetch", h.demo === true && calls.length === 0);
  A.setForceDemo(false);

  /* ---------- 6. tickerStrip: one venue, one request ---------- */
  reset();
  const stripBybit = { retCode: 0, result: { list: [
    { symbol: "ETHUSDT", lastPrice: "3400.5", price24hPcnt: "-0.02" },
    { symbol: "BTCUSDT", lastPrice: "100000.25", price24hPcnt: "0.0123" },
    { symbol: "SOLUSDT", lastPrice: "214.5", price24hPcnt: "0.05" },
    { symbol: "1000PEPEUSDT", lastPrice: "0.018", price24hPcnt: "0.01" }
  ] } };
  mockFetch([{ match: "bybit.com/v5/market/tickers?category=linear", reply: stripBybit }, ...okxRoutes]);
  let strip = await A.tickerStrip(["BTCUSDT", "ETHUSDT", "SOLUSDT"]);
  ok("strip one request total", calls.length === 1);
  ok("strip requested order kept", strip.map(r => r.symbol).join() === "BTCUSDT,ETHUSDT,SOLUSDT");
  ok("strip normalization", strip[0].lastPrice === 100000.25 && near(strip[0].priceChangePercent, 1.23, 1e-12) &&
    near(strip[1].priceChangePercent, -2, 1e-12));
  ok("strip labels", strip.venue === "bybit" && strip.source === "bybit" &&
    strip.stale === false && strip.demo === false && strip[0].venue === "bybit");

  /* strip fallback to OKX + last-good stale + demo */
  reset();
  const stripOkx = { code: "0", data: [
    { instId: "BTC-USDT-SWAP", last: "100010.5", open24h: "99000" },
    { instId: "ETH-USDT-SWAP", last: "3410", open24h: "3500" },
    { instId: "BTC-USDT", last: "1", open24h: "1" } /* spot row must be ignored */
  ] };
  mockFetch([
    { match: "bybit.com", reply: { __status: 403, body: {} } },
    { match: "okx.com/api/v5/market/tickers", reply: stripOkx }
  ]);
  strip = await A.tickerStrip(["BTCUSDT", "ETHUSDT"]);
  ok("strip fallback okx, spot row ignored", strip.venue === "okx" && strip.length === 2 &&
    strip[0].lastPrice === 100010.5);
  mockFetch(failAll);
  strip = await A.tickerStrip(["BTCUSDT", "ETHUSDT"], { timeoutMs: 100 });
  ok("strip last-good stale", strip.stale === true && strip.demo === false &&
    strip.venue === "okx" && strip[0].lastPrice === 100010.5);
  reset();
  mockFetch(failAll);
  strip = await A.tickerStrip(["BTCUSDT", "ETHUSDT"], { timeoutMs: 100 });
  ok("strip demo only if never succeeded", strip.demo === true && strip.venue === "demo" &&
    strip.length === 2 && strip[0].demo === true && strip[0].lastPrice > 0);
  mockFetch([{ match: "bybit.com/v5/market/tickers?category=linear", reply: stripBybit }]);
  strip = await A.tickerStrip();
  ok("strip default symbols filtered to venue rows", strip.venue === "bybit" && strip.length === 3);

  /* ---------- 7. aggregatedDepth stability ---------- */
  /* Seven spot venues around mid 100. Distinct qtys per venue so a
     dropped venue visibly changes totals if last-good is not merged. */
  const book = (bidQty, askQty) => ({
    bids: [["99.99", String(bidQty)], ["99.98", String(bidQty)]],
    asks: [["100.01", String(askQty)], ["100.02", String(askQty)]]
  });
  const venueBooks = {
    "api.binance.com": book(1, 1),
    "api.bybit.com": { retCode: 0, result: { b: book(2, 1).bids, a: book(2, 1).asks } },
    "www.okx.com": { code: "0", data: [book(3, 1)] },
    "api.bitget.com": { code: "00000", data: book(4, 1) },
    "api.gateio.ws": book(10, 1),          /* Gate: big bidder, will drop out */
    "api.huobi.pro": { status: "ok", tick: book(5, 1) },
    "api.exchange.coinbase.com": book(6, 1)
  };
  const aggRoutes = Object.entries(venueBooks).map(([host, body]) => ({ match: host, reply: body }));

  reset();
  mockFetch(aggRoutes);
  const agg1 = await X.aggregatedDepth("BTCUSDT");
  ok("agg poll1 all 7 included fresh", agg1.includedVenues.length === 7 &&
    agg1.freshVenues.length === 7 && agg1.staleVenues.length === 0 &&
    agg1.venuesLive === 7 && agg1.venuesFresh === 7 && agg1.venuesStale === 0 &&
    agg1.stale === false && agg1.empty === false && agg1.source === "live");
  ok("agg poll1 totals", near(agg1.bidVol, (1 + 2 + 3 + 4 + 10 + 5 + 6) * 2, 1e-9) &&
    near(agg1.askVol, 14, 1e-9) && near(agg1.bidPct, 62 / 76 * 100, 1e-9));

  /* Poll 2: Gate fails; totals must NOT swing (last-good merged). */
  mockFetch([{ match: "api.gateio.ws", reply: new Error("gate timeout") }, ...aggRoutes]);
  const agg2 = await X.aggregatedDepth("BTCUSDT");
  ok("agg poll2 gate stale-included", agg2.includedVenues.includes("Gate") &&
    agg2.staleVenues.join() === "Gate" && agg2.venuesStale === 1 &&
    agg2.venuesFresh === 6 && agg2.stale === true && agg2.allStale === false);
  ok("agg poll2 totals stable vs poll1", near(agg2.bidVol, agg1.bidVol, 1e-9) &&
    near(agg2.askVol, agg1.askVol, 1e-9) && near(agg2.bidPct, agg1.bidPct, 1e-9) &&
    near(agg2.imbalance, agg1.imbalance, 1e-12));
  const gateEntry = agg2.venues.find(v => v.venue === "Gate");
  ok("agg stale venue entry labeled", gateEntry.ok === true && gateEntry.stale === true &&
    gateEntry.fresh === false && gateEntry.ageMs >= 0 && /gate timeout/.test(gateEntry.error));

  /* Poll 3: last-good too old (maxStaleMs exceeded) -> Gate drops honestly. */
  await sleep(10);
  mockFetch([{ match: "api.gateio.ws", reply: new Error("gate timeout") }, ...aggRoutes]);
  const agg3 = await X.aggregatedDepth("BTCUSDT", { maxStaleMs: 1 });
  ok("agg stale expiry drops venue", !agg3.includedVenues.includes("Gate") &&
    agg3.staleVenues.length === 0 && near(agg3.bidVol, agg1.bidVol - 20, 1e-9));

  /* freshOnly disables last-good merge entirely. */
  mockFetch([{ match: "api.gateio.ws", reply: new Error("gate timeout") }, ...aggRoutes]);
  const agg4 = await X.aggregatedDepth("BTCUSDT", { freshOnly: true });
  ok("agg freshOnly drops failed venue", !agg4.includedVenues.includes("Gate") &&
    agg4.stale === false);

  /* All venues down with young last-goods: still merged, allStale. */
  mockFetch([{ match: "https://", reply: new Error("all down") }]);
  const agg5 = await X.aggregatedDepth("BTCUSDT");
  ok("agg all down -> last-goods merged, allStale", agg5.empty === false &&
    agg5.allStale === true && agg5.staleVenues.length === 7 &&
    near(agg5.bidVol, agg1.bidVol, 1e-9));

  /* No last-good at all: honest empty contract unchanged. */
  reset();
  mockFetch([{ match: "https://", reply: new Error("all down") }]);
  const agg6 = await X.aggregatedDepth("BTCUSDT");
  ok("agg empty contract", agg6.empty === true && agg6.mid === null &&
    agg6.bestBid === null && agg6.spread === null && agg6.bidPct === null &&
    agg6.includedVenues.length === 0 && agg6.staleVenues.length === 0 &&
    agg6.source === "unavailable" && agg6.venuesTotal === 7);

  /* Per-venue timeout: one hanging venue does not stall the merge. */
  reset();
  mockFetch([{ match: "api.gateio.ws", reply: "hang" }, ...aggRoutes]);
  const t1 = Date.now();
  const agg7 = await X.aggregatedDepth("BTCUSDT", { timeoutMs: 60 });
  ok("agg hanging venue times out, rest merged", Date.now() - t1 < 1500 &&
    agg7.includedVenues.length === 6 && !agg7.includedVenues.includes("Gate"));


  /* ---------- v4.3 persistent stale-cache fallback ---------- */
  const store = {};
  global.localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  };
  reset();
  mockFetch([
    { match: "api.bybit.com/v5/market/tickers", reply: bybitTicker },
    { match: "api.bybit.com/v5/market/orderbook", reply: bybitBook }
  ]);
  const hLive = await A.heroFeed("BTCUSDT");
  ok("persist: live hero stored", hLive.demo === false &&
    !!store["fft_lg_hero:BTCUSDT"]);
  const tickLive = await A.ticker24("BTCUSDT", "futures");
  ok("persist: live ticker stored (bybit fallback path)",
    tickLive.source === "bybit" && !!store["fft_lg_ticker:futures:BTCUSDT"]);
  /* Fresh page load during outage: memory cleared, storage remains. */
  A.clearCache();
  mockFetch([{ match: "https://", reply: new Error("all down") }]);
  const hStale = await A.heroFeed("BTCUSDT", { timeoutMs: 60 });
  ok("persist: hero stale from storage, not demo",
    hStale.stale === true && hStale.demo === false &&
    hStale.lastPrice === hLive.lastPrice && hStale.ageMs >= 0);
  ok("persist: staleInfo reports hero age",
    A.staleInfo() && A.staleInfo().what === "heroFeed");
  const tickStale = await A.ticker24("BTCUSDT", "futures");
  ok("persist: ticker stale from storage, not demo",
    tickStale.stale === true && tickStale.source === "bybit" &&
    tickStale.lastPrice === tickLive.lastPrice);
  /* Expired (>24h) storage is ignored -> labeled demo. */
  const rec = JSON.parse(store["fft_lg_hero:BTCUSDT"]);
  rec.ts = Date.now() - 25 * 36e5;
  store["fft_lg_hero:BTCUSDT"] = JSON.stringify(rec);
  A.clearCache();
  const hExpired = await A.heroFeed("BTCUSDT", { timeoutMs: 60 });
  ok("persist: expired storage ignored -> demo labeled",
    hExpired.demo === true && hExpired.stale === false);
  delete global.localStorage;

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log("ERROR", e); process.exit(1); });
