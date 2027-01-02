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


  /* ---------- v4.5.1 audit A1-A8/A10, B-H1/H2/H4/H5 ---------- */
  const failBinBybit = [
    { match: "api.binance.com", reply: new Error("binance down") },
    { match: "fapi.binance.com", reply: new Error("binance fut down") },
    { match: "api.bybit.com", reply: new Error("bybit down") }
  ];
  /* A1: OKX spot ticker units — vol24h base, volCcy24h quote. */
  reset();
  mockFetch([...failBinBybit,
    { match: "okx.com/api/v5/market/ticker?", reply: { code: "0", data: [{
      instId: "BTC-USDT", last: "100", open24h: "99", vol24h: "10",
      volCcy24h: "1000", high24h: "101", low24h: "98" }] } }]);
  const okxSpotTick = await A.ticker24("BTCUSDT", "spot");
  ok("A1 OKX spot ticker units", okxSpotTick.source === "okx" &&
    okxSpotTick.volume === 10 && okxSpotTick.quoteVolume === 1000);
  /* A1: OKX futures ticker — volCcy24h base, quote approx base*last. */
  reset();
  mockFetch([...failBinBybit,
    { match: "okx.com/api/v5/market/ticker?", reply: { code: "0", data: [{
      instId: "BTC-USDT-SWAP", last: "100", open24h: "99", vol24h: "1000",
      volCcy24h: "10", high24h: "101", low24h: "98" }] } }]);
  const okxFutTick = await A.ticker24("BTCUSDT", "futures");
  ok("A1 OKX futures ticker units", okxFutTick.volume === 10 &&
    okxFutTick.quoteVolume === 1000);
  /* A1: OKX spot all-tickers units. */
  reset();
  mockFetch([...failBinBybit,
    { match: "okx.com/api/v5/market/tickers?instType=SPOT", reply: { code: "0", data: [{
      instId: "BTC-USDT", last: "100", open24h: "99", vol24h: "10",
      volCcy24h: "1000", high24h: "101", low24h: "98" }] } }]);
  const okxAll = await A.allTickers24("spot");
  ok("A1 OKX spot allTickers units", okxAll.source === "okx" &&
    okxAll[0].volume === 10 && okxAll[0].quoteVolume === 1000);

  /* A5: 1000x mapping + scaling, 1INCH untouched. */
  ok("A5 okxInst 1000PEPE futures", A._internals.okxInst("1000PEPEUSDT", "futures") === "PEPE-USDT-SWAP");
  ok("A5 okxInst 1000PEPE spot", A._internals.okxInst("1000PEPEUSDT", "spot") === "PEPE-USDT");
  ok("A5 okxScale 1INCH untouched", A._internals.okxScale("1INCHUSDT").mult === 1);
  reset();
  mockFetch([...failBinBybit,
    { match: "okx.com/api/v5/market/ticker?", reply: { code: "0", data: [{
      instId: "PEPE-USDT-SWAP", last: "0.00001", open24h: "0.000009",
      vol24h: "5000000", volCcy24h: "2000000", high24h: "0.000011", low24h: "0.000008" }] } }]);
  const pepeTick = await A.ticker24("1000PEPEUSDT", "futures");
  ok("A5 OKX 1000PEPE price scaled x1000, base qty /1000, USD same",
    near(pepeTick.lastPrice, 0.01, 1e-12) && near(pepeTick.volume, 2000, 1e-9) &&
    near(pepeTick.quoteVolume, 20, 1e-9));

  /* A2/A3: OKX futures trades/depth contracts -> base via ctVal. */
  const okxInstRoute = { match: "okx.com/api/v5/public/instruments",
    reply: { code: "0", data: [{ instId: "BTC-USDT-SWAP", ctVal: "0.01", ctValCcy: "BTC" }] } };
  reset();
  mockFetch([...failBinBybit, okxInstRoute,
    { match: "okx.com/api/v5/market/history-trades", reply: { code: "0", data: [
      { px: "100", sz: "200", ts: "1735689600000", side: "buy" }] } }]);
  const okxTrades = await A.aggTrades("BTCUSDT", 500, { market: "futures" });
  ok("A2 OKX futures aggTrades contracts->base", okxTrades.source === "okx" &&
    near(okxTrades[0].qty, 2, 1e-12) && okxTrades.qtyUnit === "base");
  ok("A2 OKX history-trades limit clamped to 100",
    calls.some(u => u.includes("history-trades") && u.includes("limit=100")));
  reset();
  mockFetch([...failBinBybit, okxInstRoute,
    { match: "okx.com/api/v5/market/books", reply: { code: "0", data: [{
      bids: [["99", "300"]], asks: [["101", "100"]] }] } }]);
  const okxDepth = await A.depth("BTCUSDT", 50, "futures");
  ok("A3 OKX futures depth contracts->base", okxDepth.source === "okx" &&
    near(okxDepth.bids[0][1], 3, 1e-12) && near(okxDepth.asks[0][1], 1, 1e-12) &&
    okxDepth.qtyUnit === "base" && okxDepth.market === "futures");
  /* Unknown ctVal fails honestly to labeled demo, never contracts-as-base. */
  reset();
  mockFetch([...failBinBybit,
    { match: "okx.com/api/v5/public/instruments", reply: { code: "0", data: [] } },
    { match: "okx.com/api/v5/market/history-trades", reply: { code: "0", data: [
      { px: "100", sz: "200", ts: "1735689600000", side: "buy" }] } }]);
  const noCt = await A.aggTrades("BTCUSDT", 500, { market: "futures" });
  ok("A2 unknown ctVal -> labeled demo", noCt.source === "demo");

  /* A4 + funding interval: OKX fundingTime is upcoming settlement. */
  reset();
  mockFetch([...failBinBybit,
    { match: "okx.com/api/v5/public/funding-rate", reply: { code: "0", data: [{
      instId: "BTC-USDT-SWAP", fundingRate: "0.0002",
      fundingTime: "1735689600000", nextFundingTime: "1735704000000" }] } }]);
  const okxFund = await A.fundingRate("BTCUSDT");
  ok("A4 OKX funding uses fundingTime + derived 4h interval",
    okxFund.nextFundingTime === 1735689600000 && okxFund.fundingIntervalHours === 4);
  /* Binance funding interval from /fundingInfo; unknown stays null. */
  reset();
  mockFetch([
    { match: "fapi.binance.com/fapi/v1/fundingInfo", reply: [
      { symbol: "BTCUSDT", fundingIntervalHours: 4 }] },
    { match: "fapi.binance.com/fapi/v1/premiumIndex?symbol=", reply: {
      symbol: "BTCUSDT", markPrice: "100", indexPrice: "99",
      lastFundingRate: "0.0001", nextFundingTime: 1735689600000 } }]);
  const binFund = await A.fundingRate("BTCUSDT");
  ok("funding interval from Binance fundingInfo", binFund.fundingIntervalHours === 4);
  reset();
  mockFetch([
    { match: "fapi.binance.com/fapi/v1/fundingInfo", reply: [] },
    { match: "fapi.binance.com/fapi/v1/premiumIndex?symbol=", reply: {
      symbol: "ETHUSDT", markPrice: "100", indexPrice: "99",
      lastFundingRate: "0.0001", nextFundingTime: 1735689600000 } }]);
  const binFund2 = await A.fundingRate("ETHUSDT");
  ok("unknown funding interval stays null (never assumed 8h)",
    binFund2.fundingIntervalHours === null);

  /* A10c: depth sorts/merges/drops zero qty; Binance futures limit enum. */
  reset();
  mockFetch([{ match: "fapi.binance.com/fapi/v1/depth", reply: {
    bids: [["99", "1"], ["100", "2"], ["100", "3"], ["98", "0"]],
    asks: [["102", "1"], ["101", "1"]] } }]);
  const sortedDepth = await A.depth("BTCUSDT", 37, "futures");
  ok("A10 depth sorted/merged/zero-dropped",
    sortedDepth.bestBid === 100 && near(sortedDepth.bids[0][1], 5, 1e-12) &&
    sortedDepth.bestAsk === 101 && sortedDepth.bids.length === 2);
  ok("A10 Binance futures depth limit snapped to enum 50",
    calls.some(u => u.includes("/depth?") && u.includes("limit=50")));
  const normed = A._internals.normDepthLevels([["5", "1"], ["7", "2"], ["7", "1"], ["6", "0"]], true, 50);
  ok("A10 normDepthLevels direct", normed[0][0] === 7 && normed[0][1] === 3 && normed.length === 2);

  /* A10b: bare openInterest null on demo; info keeps labeled value. */
  reset(); A.setForceDemo(true);
  ok("A10 openInterest demo -> null", (await A.openInterest("BTCUSDT")) === null);
  const oiInfo = await A.openInterestInfo("BTCUSDT");
  ok("A10 openInterestInfo demo labeled", oiInfo.source === "demo" &&
    oiInfo.demo === true && oiInfo.openInterest > 0);
  A.setForceDemo(false);

  /* B-H2: klines bare-string opts actually mean futures. */
  reset();
  mockFetch([{ match: "fapi.binance.com/fapi/v1/klines", reply: [
    [1735689600000, "100", "101", "99", "100.5", "10", 1735689659999, "1000", 5, "6", "600"]] }]);
  const futK = await A.klines("BTCUSDT", "1m", 1, "futures");
  ok("B-H2 klines string opts = futures", futK.market === "futures" &&
    futK.source === "binance" && calls.some(u => u.includes("fapi.binance.com")));

  /* B-H4: aggTradesRange cap keeps newest; demo never complete. */
  reset();
  const T0 = 1735689600000;
  mockFetch([{ match: "fapi.binance.com/fapi/v1/aggTrades", reply: url => {
    const m = url.match(/startTime=(\d+)/);
    const start = m ? +m[1] : T0;
    return Array.from({ length: 10 }, (_, i) => ({
      a: start + i, p: "100", q: "1", T: start + i * 1000, m: false }));
  } }]);
  const capped = await A.aggTradesRange("BTCUSDT", T0, T0 + 2 * 3600000,
    { market: "futures", maxTrades: 15 });
  ok("B-H4 cap keeps newest trades", capped.length === 15 &&
    capped[capped.length - 1].time >= T0 + 3600000 && capped.complete === false &&
    capped.capped === true);
  reset(); A.setForceDemo(true);
  const demoRange = await A.aggTradesRange("BTCUSDT", T0, T0 + 3600000, { market: "futures" });
  ok("B-H4 demo tape complete=false", demoRange.source === "demo" && demoRange.complete === false);
  A.setForceDemo(false);

  /* A8/B-H1: aggregatedDepth crossed excluded, locked kept, spot label. */
  const aggBook = (bids, asks) => ({ bids, asks });
  const crossedRoutes = [
    { match: "api.binance.com", reply: aggBook([["99.99", "1"]], [["100.01", "1"]]) },
    { match: "api.bybit.com", reply: { retCode: 0, result: { b: [["100.05", "5"]], a: [["100.01", "5"]] } } },
    { match: "https://", reply: new Error("down") }
  ];
  reset(); mockFetch(crossedRoutes);
  const aggCross = await X.aggregatedDepth("BTCUSDT");
  ok("A8 crossed venue excluded+flagged, no fabricated spread",
    aggCross.market === "spot" && aggCross.crossedVenues.includes("Bybit") &&
    !aggCross.includedVenues.includes("Bybit") && aggCross.bestBid === 99.99 &&
    near(aggCross.spread, 0.02, 1e-9) && /displayed bins only/.test(aggCross.imbalanceScope));
  reset();
  mockFetch([
    { match: "api.binance.com", reply: aggBook([["100", "1"]], [["100", "1"]]) },
    { match: "https://", reply: new Error("down") }]);
  const aggLocked = await X.aggregatedDepth("BTCUSDT");
  ok("A8 locked book kept, spread 0 flagged",
    aggLocked.locked === true && aggLocked.spread === 0 && aggLocked.bids.length >= 1);
  reset();
  mockFetch([
    { match: "api.binance.com", reply: aggBook([["99.99", "1"]], []) },
    { match: "api.bybit.com", reply: { retCode: 0, result: { b: [], a: [["100.01", "1"]] } } },
    { match: "https://", reply: new Error("down") }]);
  const aggOne = await X.aggregatedDepth("BTCUSDT");
  ok("A8 one-sided venues kept+flagged per venue",
    aggOne.includedVenues.length === 2 &&
    aggOne.venues.filter(v => v.oneSided).length === 2 &&
    aggOne.bestBid === 99.99 && aggOne.bestAsk === 100.01);

  /* B-H5: whale rows carry venue+market on every leg. */
  reset();
  mockFetch([{ match: "api.binance.com/api/v3/aggTrades", reply: [
    { p: "100", q: "2000", T: T0, m: false }] }]);
  const wBin = await X.whaleTrades("BTCUSDT", 100000);
  ok("B-H5 whale Binance spot labeled", wBin.length === 1 &&
    wBin[0].venue === "Binance" && wBin[0].market === "spot" &&
    X.lastWhaleMarket() === "spot");
  reset();
  mockFetch([
    { match: "api.binance.com", reply: new Error("down") },
    { match: "api.bybit.com/v5/market/recent-trade", reply: { retCode: 0, result: { list: [
      { price: "100", size: "2000", time: String(T0), side: "Buy" }] } } }]);
  const wByb = await X.whaleTrades("BTCUSDT", 100000);
  ok("B-H5 whale Bybit futures labeled", wByb.length === 1 &&
    wByb[0].venue === "Bybit" && wByb[0].market === "futures" &&
    X.lastWhaleMarket() === "futures");

  /* Refresh cache clearing: keepHero preserves hero stickiness. */
  reset();
  mockFetch([
    { match: "api.bybit.com/v5/market/tickers", reply: bybitTicker },
    { match: "api.bybit.com/v5/market/orderbook", reply: bybitBook }]);
  const heroBefore = await A.heroFeed("BTCUSDT");
  A.clearCache({ keepHero: true });
  mockFetch([{ match: "https://", reply: new Error("all down") }]);
  const heroAfter = await A.heroFeed("BTCUSDT", { timeoutMs: 60 });
  ok("clearCache keepHero preserves last-good hero",
    heroBefore.demo === false && heroAfter.stale === true && heroAfter.demo === false);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log("ERROR", e); process.exit(1); });
