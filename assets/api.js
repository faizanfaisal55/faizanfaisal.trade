/* Faizan Faisal Trades — data layer (public APIs only, no keys).
 *
 * v4 accuracy rules:
 *  - Venue order Binance -> Bybit -> OKX -> demo. Every result is
 *    labeled with its source: arrays/objects carry `.source`
 *    ("binance" | "bybit" | "okx" | "demo" | "coingecko") and
 *    FFT_API.sources() reports the last source per call type, so live
 *    and demo data never silently mix on one screen.
 *  - Taker-buy volume is only reported where the venue publishes it
 *    (Binance klines). Bybit/OKX candles carry takerBuy: null — delta
 *    is NEVER estimated from candle shape.
 *  - 14 timeframes: 1m 3m 5m 15m 30m 1h 2h 4h 6h 12h 1d 3d 1w 1M.
 *    OKX uses UTC-aligned bars (1Dutc/1Wutc/1Mutc) to match Binance
 *    calendar boundaries; Bybit has no 3d, so 3d is aggregated from
 *    Bybit 1d candles (UTC-aligned groups of 3).
 *  - klines() paginates past the per-request cap (Binance spot 1000,
 *    Binance futures 1500, Bybit 1000, OKX 300) using endTime.
 *  - aggTradesRange() pages in <1h windows and by fromId inside a
 *    window (Binance rejects aggTrades windows >= 1h); trades are
 *    strictly filtered to [startTime, endTime] — never clamped into
 *    neighbouring candles. `.complete` says whether the full range
 *    was retrieved.
 *  - Demo fallback is ONE coherent seeded dataset: a deterministic
 *    hourly price path per symbol anchored to a fixed epoch, so the
 *    same symbol shows the same price in every tool/timeframe/ticker/
 *    depth at the same moment. Demo data is always labeled "demo".
 *  - v4.1 heroFeed()/tickerStrip(): single-venue fast path,
 *    Bybit -> OKX -> Binance, first success wins, <=2.5s per venue,
 *    last-good (stale:true) before demo. See block comment below.
 */
(function (global) {
  "use strict";

  const SPOT = "https://api.binance.com/api/v3";
  const FUT = "https://fapi.binance.com/fapi/v1";
  const BYBIT = "https://api.bybit.com/v5";
  const OKX = "https://www.okx.com/api/v5";
  const CG = "https://api.coingecko.com/api/v3";

  const TIMEFRAMES = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "3d", "1w", "1M"];
  const TF_MS = {
    "1m": 6e4, "3m": 18e4, "5m": 3e5, "15m": 9e5, "30m": 18e5, "1h": 36e5,
    "2h": 72e5, "4h": 144e5, "6h": 216e5, "12h": 432e5, "1d": 864e5,
    "3d": 2592e5, "1w": 6048e5, "1M": 2592e6 /* approx; calendar handled in candleEnd */
  };
  const OKX_BAR = {
    "1m": "1m", "3m": "3m", "5m": "5m", "15m": "15m", "30m": "30m",
    "1h": "1H", "2h": "2H", "4h": "4H", "6h": "6H", "12h": "12H",
    "1d": "1Dutc", "3d": "3Dutc", "1w": "1Wutc", "1M": "1Mutc"
  };
  const BYBIT_INTERVAL = {
    "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30", "1h": "60",
    "2h": "120", "4h": "240", "6h": "360", "12h": "720", "1d": "D",
    "3d": null /* aggregated from 1d */, "1w": "W", "1M": "M"
  };

  /* ---------------- source labeling / demo flag ---------------- */
  let demoMode = false;
  let forceDemo = false;
  const listeners = [];
  const lastSources = {}; /* callType -> {source, at} */
  function setDemo(v) {
    if (v !== demoMode) { demoMode = v; listeners.forEach(f => { try { f(v); } catch (e) {} }); }
  }
  function label(result, source, callType) {
    if (result && typeof result === "object") {
      try { result.source = source; } catch (e) {}
    }
    if (callType) lastSources[callType] = { source, at: Date.now() };
    /* A fresh live result clears the stale badge state (audit B §4:
       lastStale was never cleared on recovery). */
    if (source !== "demo" && source !== "unavailable" &&
        !(result && result.stale)) lastStale = null;
    /* The global demo flag tracks price-bearing calls only; an
       auxiliary success (e.g. CoinGecko caps) must not hide the fact
       that candles are demo. */
    if (callType !== "marketCaps") setDemo(source === "demo");
    return result;
  }

  /* ---------------- tiny TTL cache ---------------- */
  const cache = new Map();
  function cacheGet(key) {
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return hit.value;
    if (hit) cache.delete(key);
    return undefined;
  }
  function cacheSet(key, value, ttlMs) {
    cache.set(key, { value, expires: Date.now() + ttlMs });
    return value;
  }

  /* Persistent last-good (v4.3 stale-cache fallback): the last live
     result for hero/strip/ticker/allTickers is kept in localStorage.
     When every venue fails — including on a fresh page load during an
     outage — callers get that real data marked stale with its age
     instead of simulated data. Max age 24h; storage failures (quota,
     private mode, node tests) degrade silently to in-memory only. */
  const LG_MAX_AGE = 864e5;
  let lastStale = null; /* {what, ageMs, at} */
  function persistSet(key, value) {
    try {
      if (typeof localStorage === "undefined") return;
      localStorage.setItem("fft_lg_" + key,
        JSON.stringify({ ts: Date.now(), value }));
    } catch (e) {}
  }
  function persistGet(key) {
    try {
      if (typeof localStorage === "undefined") return null;
      const raw = localStorage.getItem("fft_lg_" + key);
      if (!raw) return null;
      const rec = JSON.parse(raw);
      if (!rec || !rec.ts || Date.now() - rec.ts > LG_MAX_AGE) return null;
      return rec; /* {ts, value} */
    } catch (e) { return null; }
  }
  function markStale(what, ts) {
    lastStale = { what, ageMs: Date.now() - ts, at: Date.now() };
    return lastStale;
  }

  async function getJson(url, timeoutMs = 9000) {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    let t = null;
    const work = (async () => {
      const r = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })();
    /* Race the timeout as well as aborting: a fetch that ignores the
       abort signal (hung socket, some proxies) must not hang callers. */
    const timeout = new Promise((_, reject) => {
      t = setTimeout(() => {
        if (ctl) { try { ctl.abort(); } catch (e) {} }
        reject(new Error("timeout after " + timeoutMs + "ms"));
      }, timeoutMs);
    });
    try { return await Promise.race([work, timeout]); }
    finally { if (t) clearTimeout(t); }
  }

  const normMarket = m => (m === true || m === "futures" || m === "perp" || m === "linear" ? "futures" : "spot");
  const baseOf = symbol => String(symbol || "").toUpperCase().replace(/USDT$/, "").replace(/[^A-Z0-9]/g, "");
  const symOf = symbol => {
    const s = String(symbol || "BTCUSDT").toUpperCase().replace(/[^A-Z0-9]/g, "");
    return s.endsWith("USDT") ? s : s + "USDT";
  };

  /* ---------------- coherent demo dataset ---------------- */
  /* One seeded hourly price path per symbol from a fixed anchor epoch.
     price(symbol, t) is a pure function of (symbol, hour), so klines of
     every timeframe, ticker, depth mid and trades all agree on the
     current price. Mean reversion toward BASE keeps paths sane. */
  /* Simulated-market anchors, kept near recent live levels (BTC
     re-anchored v4.3) so a labeled simulated fallback never shows a
     stale mock price far from the real market. */
  const BASE = { BTCUSDT: 46850, ETHUSDT: 3420, SOLUSDT: 214, BNBUSDT: 695, XRPUSDT: 2.35, DOGEUSDT: 0.32, ADAUSDT: 0.98, LINKUSDT: 22.4, AVAXUSDT: 38, NEARUSDT: 5.1, ARBUSDT: 0.82, OPUSDT: 1.75, INJUSDT: 21, SUIUSDT: 4.4, PEPEUSDT: 0.000018, WIFUSDT: 2.1, TAOUSDT: 480, RENDERUSDT: 7.2, FETUSDT: 1.35, ONDOUSDT: 1.32 };
  const DEMO_ANCHOR_HOUR = Math.floor(Date.UTC(2025, 0, 1) / 36e5);
  const demoPaths = {}; /* symbol -> {logPrices: Float64Array-ish[], computedToHour} */

  function hash01(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  }
  function demoBase(symbol) {
    if (BASE[symbol]) return BASE[symbol];
    /* Deterministic plausible base for any other symbol: $0.01-$500. */
    return Math.exp(Math.log(0.01) + hash01(symbol + ":base") * (Math.log(500) - Math.log(0.01)));
  }
  function demoLogPriceAtHour(symbol, hourIdx) {
    let path = demoPaths[symbol];
    if (!path) {
      path = demoPaths[symbol] = { logPrices: [Math.log(demoBase(symbol))], computedToHour: DEMO_ANCHOR_HOUR };
    }
    const target = Math.max(DEMO_ANCHOR_HOUR, hourIdx);
    const logBase = Math.log(demoBase(symbol));
    while (path.computedToHour < target) {
      const h = path.computedToHour + 1;
      const prev = path.logPrices[path.logPrices.length - 1];
      /* Approximately normal noise from 3 hashed uniforms. */
      const noise = (hash01(symbol + ":" + h + ":a") + hash01(symbol + ":" + h + ":b") +
                     hash01(symbol + ":" + h + ":c") - 1.5) / 1.5; /* ~[-1,1] */
      const vol = 0.006 + hash01(symbol + ":vol") * 0.006;
      const next = prev + 0.004 * (logBase - prev) + vol * noise +
                   0.0015 * Math.sin(h / 37 + hash01(symbol + ":phase") * 6.283);
      path.logPrices.push(next);
      path.computedToHour = h;
    }
    const idx = Math.min(path.logPrices.length - 1, Math.max(0, target - DEMO_ANCHOR_HOUR));
    return path.logPrices[idx];
  }
  /* Demo price at an exact timestamp: hourly path, linearly
     interpolated in log space inside the hour. Pure and coherent. */
  function demoPriceAt(symbol, timeMs) {
    const hourFloat = timeMs / 36e5;
    const h0 = Math.floor(hourFloat), frac = hourFloat - h0;
    const a = demoLogPriceAtHour(symbol, h0), b = demoLogPriceAtHour(symbol, h0 + 1);
    return Math.exp(a + (b - a) * frac);
  }
  function demoVolume(symbol, bucketStartMs, tfMs) {
    const u = hash01(symbol + ":vol:" + bucketStartMs + ":" + tfMs);
    const baseQty = 2e7 / demoBase(symbol); /* ~$20M notional per hour */
    return baseQty * (tfMs / 36e5) * (0.4 + u * 1.6);
  }
  function candleStart(timeMs, tf) {
    if (tf === "1M") { const d = new Date(timeMs); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); }
    if (tf === "1w") { /* Binance weeks start Monday 00:00 UTC */
      const day = Math.floor(timeMs / 864e5);
      const dow = (day + 3) % 7; /* 1970-01-01 was Thursday; Monday offset */
      return (day - dow) * 864e5;
    }
    const ms = TF_MS[tf] || 36e5;
    return Math.floor(timeMs / ms) * ms;
  }
  function candleEnd(startMs, tf) {
    if (tf === "1M") { const d = new Date(startMs); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }
    return startMs + (TF_MS[tf] || 36e5);
  }
  function prevCandleStart(startMs, tf) {
    if (tf === "1M") { const d = new Date(startMs); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1); }
    return startMs - (TF_MS[tf] || 36e5);
  }
  function demoKlines(symbol, tf, limit, endTime) {
    const now = Date.now();
    const endBound = endTime != null ? Math.min(endTime, now) : now;
    let start = candleStart(endBound, tf);
    const starts = [start];
    while (starts.length < limit) { start = prevCandleStart(start, tf); starts.unshift(start); }
    return starts.map(s => {
      const e = candleEnd(s, tf);
      const closeT = Math.min(e, now);
      const open = demoPriceAt(symbol, s);
      const close = demoPriceAt(symbol, closeT);
      /* Sample the path inside the candle for a coherent high/low. */
      let high = Math.max(open, close), low = Math.min(open, close);
      const steps = 8;
      for (let i = 1; i < steps; i++) {
        const p = demoPriceAt(symbol, s + (closeT - s) * i / steps);
        if (p > high) high = p;
        if (p < low) low = p;
      }
      const wiggle = 1 + hash01(symbol + ":wig:" + s + tf) * 0.0015;
      high *= wiggle; low /= wiggle;
      const volume = demoVolume(symbol, s, e - s);
      const takerShare = 0.35 + hash01(symbol + ":tb:" + s + tf) * 0.3;
      return {
        time: s, open, high, low, close, volume,
        quoteVolume: volume * close,
        trades: Math.floor(500 + hash01(symbol + ":tr:" + s) * 5000),
        takerBuy: volume * takerShare, /* demo-only, labeled as such */
        source: "demo"
      };
    });
  }
  function demoDepth(symbol, limit = 50) {
    const mid = demoPriceAt(symbol, Date.now());
    const bids = [], asks = [];
    for (let i = 1; i <= limit; i++) {
      const bq = (0.05 + hash01(symbol + ":db:" + i) * 2.4) * (i % 7 === 0 ? 4 : 1) * (100 / Math.sqrt(mid));
      const aq = (0.05 + hash01(symbol + ":da:" + i) * 2.4) * (i % 9 === 0 ? 4 : 1) * (100 / Math.sqrt(mid));
      bids.push([mid * (1 - i * 0.0004), bq]);
      asks.push([mid * (1 + i * 0.0004), aq]);
    }
    return { bids, asks };
  }
  function demoTrades(symbol, n = 400, endTime) {
    const end = endTime != null ? endTime : Date.now();
    const out = [];
    for (let i = 0; i < n; i++) {
      const t = end - (n - i) * 900;
      const price = demoPriceAt(symbol, t) * (1 + (hash01(symbol + ":dt:" + t) - 0.5) * 0.001);
      out.push({
        price, qty: (0.001 + hash01(symbol + ":dq:" + t) * 1.8) * (100 / Math.sqrt(price)),
        time: t, isBuyerMaker: hash01(symbol + ":dm:" + t) > 0.52
      });
    }
    return out;
  }
  function demoTicker(symbol) {
    const now = Date.now();
    const last = demoPriceAt(symbol, now);
    const open24 = demoPriceAt(symbol, now - 864e5);
    let high = last, low = last, quoteVolume = 0;
    for (let h = 0; h < 24; h++) {
      const p = demoPriceAt(symbol, now - h * 36e5);
      high = Math.max(high, p); low = Math.min(low, p);
      quoteVolume += demoVolume(symbol, now - h * 36e5, 36e5) * p;
    }
    return {
      symbol, lastPrice: last, openPrice: open24,
      priceChangePercent: (last / open24 - 1) * 100,
      quoteVolume, volume: quoteVolume / last, highPrice: high, lowPrice: low
    };
  }

  /* ---------------- venue normalizers ---------------- */
  const binanceKline = k => ({
    time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4],
    volume: +k[5], quoteVolume: +k[7], trades: k[8], takerBuy: +k[9]
  });
  const bybitKline = k => ({
    time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4],
    volume: +k[5], quoteVolume: +k[6], trades: null, takerBuy: null /* not published */
  });
  /* 1000x contracts (v4.5.1, audit A5): Binance/Bybit list e.g.
     1000PEPEUSDT (price per 1000 PEPE); OKX lists PEPE-USDT-SWAP
     (price per 1 PEPE) and 1000PEPE-USDT-SWAP does not exist
     (code 51001). Map to the unscaled OKX instrument and rescale:
     price x multiplier, base qty / multiplier, quote/USD unchanged
     — never a silent 1/1000 price. Only the standard multiplier
     prefixes are stripped (1INCH etc. are untouched). */
  function okxScale(symbol) {
    const m = baseOf(symbol).match(/^(1000|10000|100000|1000000)([A-Z][A-Z0-9]*)$/);
    return m ? { mult: +m[1], base: m[2] } : { mult: 1, base: baseOf(symbol) };
  }
  function okxKline(k, market, mult) {
    const sc = mult || 1;
    return {
      time: +k[0], open: +k[1] * sc, high: +k[2] * sc, low: +k[3] * sc, close: +k[4] * sc,
      /* spot: vol = base qty; swap: vol = contracts, volCcy = base qty */
      volume: (market === "futures" ? +k[6] : +k[5]) / sc,
      quoteVolume: +k[7], trades: null, takerBuy: null, /* not published */
      confirmed: k[8] === "1"
    };
  }
  const okxInst = (symbol, market) =>
    okxScale(symbol).base + "-USDT" + (market === "futures" ? "-SWAP" : "");

  /* OKX swap contract size (v4.5.1, audit A2/A3): trade/book `sz` is
     in CONTRACTS; base qty = sz * ctVal. Cached per instrument
     (shared with heroFeed) so this adds no polling. Returns null
     when ctVal is unknown or not denominated in the base coin —
     callers then fail honestly instead of showing contract qty as
     base qty (100x BTC error). */
  async function okxCtValFor(symbol) {
    const inst = okxInst(symbol, "futures");
    const cachedCt = okxCtVal.get(inst);
    if (cachedCt) return cachedCt.ctValCcy === okxScale(symbol).base ? cachedCt.ctVal : null;
    try {
      const info = await getJson(`${OKX}/public/instruments?instType=SWAP&instId=${inst}`, 6000);
      if (info && info.code === "0" && info.data && info.data.length) {
        const ct = { ctVal: +info.data[0].ctVal, ctValCcy: info.data[0].ctValCcy };
        if (ct.ctVal > 0) {
          okxCtVal.set(inst, ct);
          return ct.ctValCcy === okxScale(symbol).base ? ct.ctVal : null;
        }
      }
    } catch (e) { /* unknown ctVal: caller fails honestly */ }
    return null;
  }

  /* Aggregate consecutive candles (e.g. Bybit 1d -> 3d, UTC groups). */
  function aggregateKlines(klines, groupMs) {
    const groups = new Map();
    for (const c of klines) {
      const key = Math.floor(c.time / groupMs) * groupMs;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(c);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]).map(([time, cs]) => {
      const takerKnown = cs.every(c => c.takerBuy !== null && c.takerBuy !== undefined);
      return {
        time, open: cs[0].open, close: cs[cs.length - 1].close,
        high: Math.max(...cs.map(c => c.high)), low: Math.min(...cs.map(c => c.low)),
        volume: cs.reduce((a, c) => a + c.volume, 0),
        quoteVolume: cs.reduce((a, c) => a + (c.quoteVolume || 0), 0),
        trades: cs.every(c => c.trades != null) ? cs.reduce((a, c) => a + c.trades, 0) : null,
        takerBuy: takerKnown ? cs.reduce((a, c) => a + c.takerBuy, 0) : null
      };
    });
  }

  /* ---------------- klines with pagination ---------------- */
  async function binanceKlinesPage(symbol, tf, limit, market, endTime) {
    const base = market === "futures" ? FUT : SPOT;
    const cap = market === "futures" ? 1500 : 1000;
    let url = `${base}/klines?symbol=${symbol}&interval=${tf}&limit=${Math.min(limit, cap)}`;
    if (endTime != null) url += `&endTime=${Math.floor(endTime)}`;
    const d = await getJson(url);
    if (!Array.isArray(d)) throw new Error("Binance klines shape");
    return d.map(binanceKline);
  }
  async function bybitKlinesPage(symbol, tf, limit, market, endTime) {
    if (tf === "3d") {
      const daily = await bybitKlinesPage(symbol, "1d", Math.min(1000, limit * 3 + 3), market, endTime);
      return aggregateKlines(daily, TF_MS["3d"]);
    }
    const category = market === "futures" ? "linear" : "spot";
    let url = `${BYBIT}/market/kline?category=${category}&symbol=${symbol}` +
              `&interval=${BYBIT_INTERVAL[tf]}&limit=${Math.min(limit, 1000)}`;
    if (endTime != null) url += `&end=${Math.floor(endTime)}`;
    const d = await getJson(url);
    if (!d || d.retCode !== 0 || !d.result || !Array.isArray(d.result.list))
      throw new Error("Bybit klines: " + ((d && d.retMsg) || "shape"));
    return d.result.list.map(bybitKline).reverse(); /* Bybit returns newest first */
  }
  async function okxKlinesPage(symbol, tf, limit, market, endTime) {
    /* /market/candles only serves the most recent ~1440 bars;
       /market/history-candles (limit 100) serves older pages. */
    const historical = endTime != null && endTime < Date.now() - TF_MS[tf] * 100;
    let url = `${OKX}/market/${historical ? "history-candles" : "candles"}` +
              `?instId=${okxInst(symbol, market)}&bar=${OKX_BAR[tf]}` +
              `&limit=${Math.min(limit, historical ? 100 : 300)}`;
    if (endTime != null) url += `&after=${Math.floor(endTime)}`; /* records before this ts */
    const d = await getJson(url);
    if (!d || d.code !== "0" || !Array.isArray(d.data)) throw new Error("OKX klines: " + ((d && d.msg) || "shape"));
    return d.data.map(k => okxKline(k, market, okxScale(symbol).mult)).reverse();
  }
  const KLINE_VENUES = [
    { source: "binance", page: binanceKlinesPage, cap: m => (m === "futures" ? 1500 : 1000) },
    { source: "bybit", page: bybitKlinesPage, cap: () => 1000 },
    { source: "okx", page: okxKlinesPage, cap: () => 300 }
  ];

  async function paginateKlines(venue, symbol, tf, limit, market, endTime) {
    const out = [];
    let cursorEnd = endTime != null ? endTime : null;
    let guard = 0;
    while (out.length < limit && guard++ < 40) {
      const want = limit - out.length;
      const page = await venue.page(symbol, tf, want, market, cursorEnd);
      if (!page.length) break;
      const fresh = out.length ? page.filter(c => c.time < out[0].time) : page;
      if (!fresh.length) break;
      out.unshift(...fresh);
      cursorEnd = fresh[0].time - 1;
      /* Short page != exhausted (OKX history pages cap at 100);
         the loop ends on an empty/non-fresh page or the guard. */
    }
    return out.slice(-limit);
  }

  /* klines(symbol, tf, limit, opts | futuresBoolean)
     opts: {market:"spot"|"futures", endTime, closedOnly, noCache} */
  async function klines(symbol, tf = "1h", limit = 300, opts = {}) {
    symbol = symOf(symbol);
    if (typeof opts === "boolean") opts = { market: opts ? "futures" : "spot" };
    /* A bare string used to silently mean spot (audit B-H2): accept
       "futures"/"spot" as the market it plainly names. */
    if (typeof opts === "string") opts = { market: opts };
    const market = normMarket(opts.market);
    if (!TF_MS[tf]) tf = "1h";
    const cacheKey = `k:${symbol}:${tf}:${limit}:${market}:${opts.endTime || ""}:${opts.closedOnly ? 1 : 0}`;
    if (!opts.noCache && !forceDemo) {
      const hit = cacheGet(cacheKey);
      if (hit) return hit;
    }
    let result = null, source = "demo";
    if (!forceDemo) {
      for (const venue of KLINE_VENUES) {
        try {
          const data = await paginateKlines(venue, symbol, tf, limit, market, opts.endTime);
          if (data.length) { result = data; source = venue.source; break; }
        } catch (e) { /* try next venue */ }
      }
    }
    if (!result) { result = demoKlines(symbol, tf, limit, opts.endTime); source = "demo"; }
    if (opts.closedOnly && result.length) {
      const last = result[result.length - 1];
      if (candleEnd(last.time, tf) > Date.now()) result = result.slice(0, -1);
    }
    result.symbol = symbol; result.tf = tf; result.market = market;
    label(result, source, "klines");
    if (source !== "demo" && !opts.noCache) cacheSet(cacheKey, result, 10000);
    return result;
  }

  /* ---------------- symbols universe ---------------- */
  async function symbols(market = "spot", opts = {}) {
    market = normMarket(market);
    const cacheKey = "symbols:" + market;
    if (!opts.noCache && !forceDemo) { const hit = cacheGet(cacheKey); if (hit) return hit; }
    let result = null, source = "demo";
    if (!forceDemo) {
      try {
        if (market === "futures") {
          const d = await getJson(`${FUT}/exchangeInfo`, 15000);
          result = d.symbols
            .filter(s => s.status === "TRADING" && s.contractType === "PERPETUAL" && s.quoteAsset === "USDT")
            .map(s => ({ symbol: s.symbol, base: s.baseAsset, quote: "USDT", market }));
        } else {
          const d = await getJson(`${SPOT}/exchangeInfo`, 20000);
          result = d.symbols
            .filter(s => s.status === "TRADING" && s.quoteAsset === "USDT" && s.isSpotTradingAllowed)
            .map(s => ({ symbol: s.symbol, base: s.baseAsset, quote: "USDT", market }));
        }
        source = "binance";
      } catch (e) {
        try {
          const category = market === "futures" ? "linear" : "spot";
          const d = await getJson(`${BYBIT}/market/instruments-info?category=${category}&limit=1000`, 15000);
          if (!d || d.retCode !== 0) throw new Error("Bybit instruments");
          result = d.result.list
            .filter(s => s.status === "Trading" && s.quoteCoin === "USDT" &&
                         (market === "spot" || s.contractType === "LinearPerpetual"))
            .map(s => ({ symbol: s.symbol, base: s.baseCoin, quote: "USDT", market }));
          source = "bybit";
        } catch (e2) {
          try {
            const instType = market === "futures" ? "SWAP" : "SPOT";
            const d = await getJson(`${OKX}/public/instruments?instType=${instType}`, 15000);
            if (!d || d.code !== "0") throw new Error("OKX instruments");
            result = d.data
              .filter(s => s.state === "live" && (market === "futures"
                ? s.instId.endsWith("-USDT-SWAP") : s.instId.endsWith("-USDT")))
              .map(s => {
                const base = s.instId.split("-")[0];
                return { symbol: base + "USDT", base, quote: "USDT", market };
              });
            source = "okx";
          } catch (e3) { result = null; }
        }
      }
    }
    if (!result || !result.length) {
      result = Object.keys(BASE).map(s => ({ symbol: s, base: baseOf(s), quote: "USDT", market }));
      source = "demo";
    }
    result.sort((a, b) => a.symbol.localeCompare(b.symbol));
    label(result, source, "symbols");
    if (source !== "demo") cacheSet(cacheKey, result, 3600000);
    return result;
  }

  /* ---------------- tickers ---------------- */
  const normTicker = t => ({
    symbol: t.symbol, lastPrice: +t.lastPrice, openPrice: +t.openPrice,
    priceChangePercent: +t.priceChangePercent, quoteVolume: +t.quoteVolume,
    volume: +t.volume, highPrice: +t.highPrice, lowPrice: +t.lowPrice
  });
  async function ticker24(symbol, market = "spot") {
    symbol = symOf(symbol); market = normMarket(market);
    const lgKey = "ticker:" + market + ":" + symbol;
    const done = (result, source) => {
      persistSet(lgKey, { ...result, source });
      return label(result, source, "ticker24");
    };
    if (!forceDemo) {
      try {
        const d = await getJson(`${market === "futures" ? FUT : SPOT}/ticker/24hr?symbol=${symbol}`);
        return done(normTicker(d), "binance");
      } catch (e) {
        try {
          const category = market === "futures" ? "linear" : "spot";
          const d = await getJson(`${BYBIT}/market/tickers?category=${category}&symbol=${symbol}`);
          if (!d || d.retCode !== 0 || !d.result.list.length) throw new Error("Bybit ticker");
          const t = d.result.list[0];
          return done({
            symbol, lastPrice: +t.lastPrice, openPrice: +t.prevPrice24h,
            priceChangePercent: +t.price24hPcnt * 100, quoteVolume: +t.turnover24h,
            volume: +t.volume24h, highPrice: +t.highPrice24h, lowPrice: +t.lowPrice24h
          }, "bybit");
        } catch (e2) {
          try {
            const d = await getJson(`${OKX}/market/ticker?instId=${okxInst(symbol, market)}`);
            if (!d || d.code !== "0") throw new Error("OKX ticker");
            const t = d.data[0];
            const sc = okxScale(symbol).mult;
            /* OKX units (audit A1): spot vol24h = base qty,
               volCcy24h = QUOTE (USDT) volume; swap volCcy24h =
               base qty, quote approximated with last price. */
            return done({
              symbol, lastPrice: +t.last * sc, openPrice: +t.open24h * sc,
              priceChangePercent: (+t.last / +t.open24h - 1) * 100,
              quoteVolume: market === "futures" ? +t.volCcy24h * +t.last : +t.volCcy24h,
              volume: (market === "futures" ? +t.volCcy24h : +t.vol24h) / sc,
              highPrice: +t.high24h * sc, lowPrice: +t.low24h * sc
            }, "okx");
          } catch (e3) { /* stale/demo below */ }
        }
      }
      const lg = persistGet(lgKey);
      if (lg && lg.value && lg.value.lastPrice > 0) {
        const stale = { ...lg.value, stale: true, ageMs: Date.now() - lg.ts };
        markStale("ticker24", lg.ts);
        return label(stale, lg.value.source || "stale", "ticker24");
      }
    }
    return label(demoTicker(symbol), "demo", "ticker24");
  }

  async function allTickers24(market = "spot", opts = {}) {
    market = normMarket(market);
    const cacheKey = "tickers:" + market;
    if (!opts.noCache && !forceDemo) { const hit = cacheGet(cacheKey); if (hit) return hit; }
    let result = null, source = "demo";
    if (!forceDemo) {
      try {
        const d = await getJson(`${market === "futures" ? FUT : SPOT}/ticker/24hr`, 15000);
        result = d.filter(t => t.symbol.endsWith("USDT")).map(normTicker);
        source = "binance";
      } catch (e) {
        try {
          const category = market === "futures" ? "linear" : "spot";
          const d = await getJson(`${BYBIT}/market/tickers?category=${category}`, 15000);
          if (!d || d.retCode !== 0) throw new Error("Bybit tickers");
          result = d.result.list.filter(t => t.symbol.endsWith("USDT")).map(t => ({
            symbol: t.symbol, lastPrice: +t.lastPrice, openPrice: +t.prevPrice24h,
            priceChangePercent: +t.price24hPcnt * 100, quoteVolume: +t.turnover24h,
            volume: +t.volume24h, highPrice: +t.highPrice24h, lowPrice: +t.lowPrice24h
          }));
          source = "bybit";
        } catch (e2) {
          try {
            const instType = market === "futures" ? "SWAP" : "SPOT";
            const d = await getJson(`${OKX}/market/tickers?instType=${instType}`, 15000);
            if (!d || d.code !== "0") throw new Error("OKX tickers");
            result = d.data
              .filter(t => market === "futures" ? t.instId.endsWith("-USDT-SWAP") : t.instId.endsWith("-USDT"))
              .map(t => ({
                symbol: t.instId.split("-")[0] + "USDT", lastPrice: +t.last, openPrice: +t.open24h,
                priceChangePercent: (+t.last / +t.open24h - 1) * 100,
                /* spot volCcy24h is already quote volume (audit A1) */
                quoteVolume: market === "futures" ? +t.volCcy24h * +t.last : +t.volCcy24h,
                volume: market === "futures" ? +t.volCcy24h : +t.vol24h,
                highPrice: +t.high24h, lowPrice: +t.low24h
              }));
            source = "okx";
          } catch (e3) { result = null; }
        }
      }
    }
    if ((!result || !result.length) && !forceDemo) {
      const lg = persistGet("alltickers:" + market);
      if (lg && Array.isArray(lg.value) && lg.value.length) {
        result = lg.value; source = lg.value.source || "stale";
        result.stale = true; result.ageMs = Date.now() - lg.ts;
        markStale("allTickers24", lg.ts);
      }
    }
    if (!result || !result.length) {
      result = Object.keys(BASE).map(demoTicker);
      source = "demo";
    }
    label(result, source, "allTickers24");
    if (source !== "demo" && !result.stale) {
      cacheSet(cacheKey, result, 30000);
      const slim = result.map(t => ({ symbol: t.symbol, lastPrice: t.lastPrice,
        openPrice: t.openPrice, priceChangePercent: t.priceChangePercent,
        quoteVolume: t.quoteVolume, volume: t.volume,
        highPrice: t.highPrice, lowPrice: t.lowPrice }));
      slim.source = source;
      persistSet("alltickers:" + market, slim);
    }
    return result;
  }

  /* ---------------- depth ---------------- */
  /* Sort best-first, merge duplicate prices, drop qty<=0/non-finite
     (audit A10c: venue order was trusted blindly). */
  function normDepthLevels(raw, isBid, limit) {
    const merged = new Map();
    (raw || []).forEach(x => {
      const px = +x[0], q = +x[1];
      if (isFinite(px) && isFinite(q) && px > 0 && q > 0)
        merged.set(px, (merged.get(px) || 0) + q);
    });
    return Array.from(merged.entries())
      .sort((a, b) => isBid ? b[0] - a[0] : a[0] - b[0])
      .slice(0, limit || 50);
  }
  function depthResult(symbol, bids, asks, source, market, limit) {
    bids = normDepthLevels(bids, true, limit);
    asks = normDepthLevels(asks, false, limit);
    const bestBid = bids.length ? bids[0][0] : null;
    const bestAsk = asks.length ? asks[0][0] : null;
    const mid = bestBid !== null && bestAsk !== null ? (bestBid + bestAsk) / 2
      : (bestBid !== null ? bestBid : bestAsk);
    return label({
      symbol, bids, asks, bestBid, bestAsk, mid,
      market: market || "spot", qtyUnit: "base",
      crossed: bestBid !== null && bestAsk !== null && bestBid > bestAsk,
      locked: bestBid !== null && bestAsk !== null && bestBid === bestAsk,
      spread: bestBid !== null && bestAsk !== null ? bestAsk - bestBid : null,
      updatedAt: Date.now()
    }, source, "depth");
  }
  async function depth(symbol, limit = 50, market = "spot") {
    symbol = symOf(symbol); market = normMarket(market);
    if (!forceDemo) {
      try {
        /* Binance futures depth limit is an enum (5/10/20/50/100/500/1000). */
        const binLimit = market === "futures"
          ? [5, 10, 20, 50, 100, 500, 1000].find(v => v >= limit) || 1000
          : Math.min(limit, 5000);
        const d = await getJson(`${market === "futures" ? FUT : SPOT}/depth?symbol=${symbol}&limit=${binLimit}`);
        if (!Array.isArray(d.bids) || !Array.isArray(d.asks)) throw new Error("Binance depth shape");
        return depthResult(symbol, d.bids, d.asks, "binance", market, limit);
      } catch (e) {
        try {
          const category = market === "futures" ? "linear" : "spot";
          const d = await getJson(`${BYBIT}/market/orderbook?category=${category}&symbol=${symbol}&limit=${Math.min(limit, 200)}`);
          if (!d || d.retCode !== 0) throw new Error("Bybit depth");
          return depthResult(symbol, d.result.b, d.result.a, "bybit", market, limit);
        } catch (e2) {
          try {
            const d = await getJson(`${OKX}/market/books?instId=${okxInst(symbol, market)}&sz=${Math.min(limit, 400)}`);
            if (!d || d.code !== "0" || !d.data.length) throw new Error("OKX depth");
            const sc = okxScale(symbol).mult;
            /* Swap book sz is contracts -> base via ctVal (audit A3);
               unknown ctVal fails honestly to labeled demo. */
            let qtyScale = 1 / sc;
            if (market === "futures") {
              const ctVal = await okxCtValFor(symbol);
              if (!(ctVal > 0)) throw new Error("OKX ctVal unknown");
              qtyScale = ctVal / sc;
            }
            const conv = rows => rows.map(x => [+x[0] * sc, +x[1] * qtyScale]);
            return depthResult(symbol, conv(d.data[0].bids), conv(d.data[0].asks), "okx", market, limit);
          } catch (e3) { /* demo below */ }
        }
      }
    }
    const d = demoDepth(symbol, limit);
    return depthResult(symbol, d.bids, d.asks, "demo", market, limit);
  }

  /* ---------------- trades ---------------- */
  const binanceTrade = t => ({ id: t.a, price: +t.p, qty: +t.q, time: t.T, isBuyerMaker: !!t.m });
  async function aggTrades(symbol, limit = 500, opts = {}) {
    symbol = symOf(symbol);
    const market = normMarket(opts.market);
    let result = null, source = "demo";
    if (!forceDemo) {
      try {
        const d = await getJson(`${market === "futures" ? FUT : SPOT}/aggTrades?symbol=${symbol}&limit=${Math.min(limit, 1000)}`);
        if (!Array.isArray(d)) throw new Error("Binance trades shape");
        result = d.map(binanceTrade); source = "binance";
      } catch (e) {
        try {
          const category = market === "futures" ? "linear" : "spot";
          const d = await getJson(`${BYBIT}/market/recent-trade?category=${category}&symbol=${symbol}&limit=${Math.min(limit, 1000)}`);
          if (!d || d.retCode !== 0) throw new Error("Bybit trades");
          result = d.result.list.map(t => ({
            price: +t.price, qty: +t.size, time: +t.time,
            isBuyerMaker: String(t.side).toLowerCase() === "sell" /* side = taker side */
          })).reverse();
          source = "bybit";
        } catch (e2) {
          try {
            /* OKX history-trades caps at 100 prints; asking for more
               can reject the whole call (audit B-M10). */
            const d = await getJson(`${OKX}/market/history-trades?instId=${okxInst(symbol, market)}&limit=${Math.min(limit, 100)}`);
            if (!d || d.code !== "0") throw new Error("OKX trades");
            const sc = okxScale(symbol).mult;
            /* Swap sz is contracts -> base via ctVal (audit A2);
               unknown ctVal fails honestly to labeled demo. */
            let qtyScale = 1 / sc;
            if (market === "futures") {
              const ctVal = await okxCtValFor(symbol);
              if (!(ctVal > 0)) throw new Error("OKX ctVal unknown");
              qtyScale = ctVal / sc;
            }
            result = d.data.map(t => ({
              price: +t.px * sc, qty: +t.sz * qtyScale, time: +t.ts,
              isBuyerMaker: String(t.side).toLowerCase() === "sell"
            })).reverse();
            source = "okx";
          } catch (e3) { result = null; }
        }
      }
    }
    if (!result) { result = demoTrades(symbol, limit); source = "demo"; }
    result.symbol = symbol; result.market = market; result.qtyUnit = "base";
    return label(result, source, "aggTrades");
  }

  /* aggTradesRange(symbol, startTime, endTime, opts{market, maxTrades})
     Binance: page <1h windows; inside a window page by fromId.
     Result strictly inside [startTime, endTime]; .complete=false when
     capped by maxTrades or served from a recent-trades fallback. */
  async function aggTradesRange(symbol, startTime, endTime, opts = {}) {
    if (typeof opts === "number") opts = { maxTrades: opts };
    symbol = symOf(symbol);
    const market = normMarket(opts.market);
    const maxTrades = opts.maxTrades || 20000;
    const base = market === "futures" ? FUT : SPOT;
    if (!forceDemo) {
      try {
        const out = [];
        let complete = true;
        const WINDOW = 59 * 60000; /* Binance aggTrades window must be < 1h */
        /* Newest window first (audit B-H4): when the cap binds we
           stop before fetching older windows, so keeping the newest
           trades costs no extra requests. */
        const windows = [];
        for (let w = startTime; w <= endTime; w += WINDOW)
          windows.push([w, Math.min(endTime, w + WINDOW - 1)]);
        for (let wi = windows.length - 1; wi >= 0; wi--) {
          const [wStart, wEnd] = windows[wi];
          let fromId = null;
          for (;;) {
            let url = `${base}/aggTrades?symbol=${symbol}&limit=1000`;
            url += fromId !== null ? `&fromId=${fromId}` : `&startTime=${wStart}&endTime=${wEnd}`;
            const d = await getJson(url);
            if (!Array.isArray(d)) throw new Error("Binance aggTrades shape");
            const batch = d.map(binanceTrade).filter(t => t.time >= wStart && t.time <= wEnd);
            out.push(...batch);
            if (out.length > maxTrades) complete = false;
            if (d.length < 1000) break;
            const last = d[d.length - 1];
            if (last.T > wEnd) break;
            fromId = last.a + 1;
          }
          if (out.length >= maxTrades && wi > 0) { complete = false; break; }
        }
        out.sort((a, b) => a.time - b.time);
        /* Cap keeps the NEWEST trades (audit B-H4): keeping the
           earliest left the live/rightmost footprint candles empty
           on busy symbols. complete=false still flags the cap. */
        const trimmed = out.slice(-maxTrades);
        trimmed.complete = complete && out.length <= maxTrades;
        trimmed.capped = out.length > maxTrades || !complete;
        trimmed.symbol = symbol; trimmed.market = market;
        return label(trimmed, "binance", "aggTradesRange");
      } catch (e) {
        /* Recent-trades fallback, strictly filtered; completeness only
           claimed if the returned span covers the whole request. */
        try {
          const recent = await aggTrades(symbol, 1000, { market });
          if (recent.source !== "demo") {
            const filtered = recent.filter(t => t.time >= startTime && t.time <= endTime);
            filtered.complete = recent.length > 0 &&
              recent[0].time <= startTime && recent[recent.length - 1].time >= Math.min(endTime, Date.now());
            filtered.capped = !filtered.complete;
            filtered.symbol = symbol; filtered.market = market;
            return label(filtered, recent.source, "aggTradesRange");
          }
        } catch (e2) { /* demo below */ }
      }
    }
    const span = Math.max(1, endTime - startTime);
    const n = Math.min(maxTrades, Math.max(50, Math.floor(span / 900)));
    const demo = demoTrades(symbol, n, endTime).filter(t => t.time >= startTime && t.time <= endTime);
    /* Simulated tape is never "complete" real tape (audit B §2). */
    demo.complete = false; demo.symbol = symbol; demo.market = market;
    return label(demo, "demo", "aggTradesRange");
  }

  /* ---------------- exact rolling change ---------------- */
  /* rollingChange(symbol, hours, opts{market}): priceThen = open of
     the 1m candle containing (now - hours); priceNow = last 1m close.
     Exact-timestamp, not top-of-hour. */
  async function rollingChange(symbol, hours, opts = {}) {
    const all = await rollingChanges(symbol, [hours], opts);
    return all[hours];
  }
  async function rollingChanges(symbol, hoursList, opts = {}) {
    symbol = symOf(symbol);
    const market = normMarket(opts.market);
    const maxHours = Math.max(...hoursList);
    const need = Math.ceil(maxHours * 60) + 5;
    const k = await klines(symbol, "1m", need, { market });
    const now = Date.now();
    const out = {};
    for (const hours of hoursList) {
      const targetCandleTime = Math.floor((now - hours * 3600000) / 60000) * 60000;
      let then = null;
      for (const c of k) {
        if (c.time === targetCandleTime) { then = c; break; }
        if (c.time < targetCandleTime) then = c; else break;
      }
      const priceNow = k.length ? k[k.length - 1].close : null;
      out[hours] = then && priceNow !== null ? {
        symbol, hours, market,
        changePct: (priceNow / then.open - 1) * 100,
        priceNow, priceThen: then.open, atTime: then.time,
        exact: then.time === targetCandleTime, source: k.source
      } : { symbol, hours, market, changePct: null, priceNow, priceThen: null, atTime: null, exact: false, source: k.source };
    }
    lastSources.rollingChange = { source: k.source, at: Date.now() };
    return out;
  }

  /* ---------------- futures meta / OI ---------------- */
  /* Funding interval from venue data, never assumed 8h (audit B-M2):
     Binance /fundingInfo (cached 1h, best-effort parallel), Bybit
     fundingIntervalHour, OKX derived from funding/next times. */
  async function binanceFundingIntervals() {
    const hit = cacheGet("fundingIntervals");
    if (hit) return hit;
    try {
      const d = await getJson(`${FUT}/fundingInfo`, 8000);
      if (!Array.isArray(d)) return {};
      const map = {};
      d.forEach(t => { if (t.symbol && +t.fundingIntervalHours > 0)
        map[t.symbol] = +t.fundingIntervalHours; });
      cacheSet("fundingIntervals", map, 3600000);
      return map;
    } catch (e) { return {}; }
  }
  async function futuresMeta(opts = {}) {
    const cacheKey = "futuresMeta";
    if (!opts.noCache && !forceDemo) { const hit = cacheGet(cacheKey); if (hit) return hit; }
    let result = null, source = "demo";
    if (!forceDemo) {
      try {
        const [d, intervals] = await Promise.all([
          getJson(`${FUT}/premiumIndex`, 15000), binanceFundingIntervals()]);
        if (!Array.isArray(d)) throw new Error("Binance premiumIndex shape");
        result = d.filter(t => t.symbol.endsWith("USDT")).map(t => ({
          symbol: t.symbol, markPrice: +t.markPrice, indexPrice: +t.indexPrice,
          lastFundingRate: +t.lastFundingRate, nextFundingTime: t.nextFundingTime,
          fundingIntervalHours: intervals[t.symbol] || null
        }));
        source = "binance";
      } catch (e) {
        try {
          const d = await getJson(`${BYBIT}/market/tickers?category=linear`, 15000);
          if (!d || d.retCode !== 0) throw new Error("Bybit tickers");
          result = d.result.list.filter(t => t.symbol.endsWith("USDT")).map(t => ({
            symbol: t.symbol, markPrice: +t.markPrice, indexPrice: +t.indexPrice,
            lastFundingRate: +t.fundingRate, nextFundingTime: +t.nextFundingTime,
            fundingIntervalHours: +t.fundingIntervalHour > 0 ? +t.fundingIntervalHour : null,
            openInterest: +t.openInterest, lastPrice: +t.lastPrice
          }));
          source = "bybit";
        } catch (e2) {
          try {
            /* OKX mark prices for all swaps; funding is per-symbol
               only on OKX, so it stays null here (never invented).
               Use fundingRate(symbol) for a single coin. */
            const d = await getJson(`${OKX}/public/mark-price?instType=SWAP`, 15000);
            if (!d || d.code !== "0") throw new Error("OKX mark-price");
            result = d.data.filter(t => t.instId.endsWith("-USDT-SWAP")).map(t => ({
              symbol: t.instId.split("-")[0] + "USDT", markPrice: +t.markPx,
              indexPrice: null, lastFundingRate: null, nextFundingTime: null,
              fundingIntervalHours: null
            }));
            source = "okx";
          } catch (e3) { result = null; }
        }
      }
    }
    if (!result) {
      result = Object.keys(BASE).map(s => ({
        symbol: s, markPrice: demoPriceAt(s, Date.now()), indexPrice: demoPriceAt(s, Date.now()),
        lastFundingRate: (hash01(s + ":funding") - 0.5) * 0.001,
        fundingIntervalHours: 8,
        nextFundingTime: Math.ceil(Date.now() / (8 * 3600000)) * 8 * 3600000
      }));
      source = "demo";
    }
    label(result, source, "futuresMeta");
    if (source !== "demo") cacheSet(cacheKey, result, 30000);
    return result;
  }

  /* Single-symbol funding: {symbol, lastFundingRate, nextFundingTime,
     markPrice, source}; rate null when no venue answers. */
  async function fundingRate(symbol) {
    symbol = symOf(symbol);
    if (!forceDemo) {
      try {
        const [d, intervals] = await Promise.all([
          getJson(`${FUT}/premiumIndex?symbol=${symbol}`), binanceFundingIntervals()]);
        return label({ symbol, lastFundingRate: +d.lastFundingRate,
          nextFundingTime: d.nextFundingTime, markPrice: +d.markPrice,
          fundingIntervalHours: intervals[symbol] || null,
          indexPrice: +d.indexPrice }, "binance", "fundingRate");
      } catch (e) {
        try {
          const d = await getJson(`${BYBIT}/market/tickers?category=linear&symbol=${symbol}`);
          if (!d || d.retCode !== 0 || !d.result.list.length) throw new Error("Bybit funding");
          const t = d.result.list[0];
          return label({ symbol, lastFundingRate: +t.fundingRate,
            nextFundingTime: +t.nextFundingTime, markPrice: +t.markPrice,
            fundingIntervalHours: +t.fundingIntervalHour > 0 ? +t.fundingIntervalHour : null,
            indexPrice: +t.indexPrice }, "bybit", "fundingRate");
        } catch (e2) {
          try {
            const d = await getJson(`${OKX}/public/funding-rate?instId=${okxInst(symbol, "futures")}`);
            if (!d || d.code !== "0" || !d.data.length) throw new Error("OKX funding");
            const t = d.data[0];
            /* Upcoming settlement is fundingTime; nextFundingTime is
               the one AFTER (audit A4, countdown was one interval late). */
            const ft = +t.fundingTime, nft = +t.nextFundingTime;
            return label({ symbol, lastFundingRate: +t.fundingRate,
              nextFundingTime: ft > 0 ? ft : (nft > 0 ? nft : null),
              fundingIntervalHours: ft > 0 && nft > ft ? (nft - ft) / 3600000 : null,
              markPrice: null, indexPrice: null }, "okx", "fundingRate");
          } catch (e3) { /* fall through */ }
        }
      }
    }
    return label({ symbol, lastFundingRate: null, nextFundingTime: null,
      fundingIntervalHours: null,
      markPrice: null, indexPrice: null }, "unavailable", "fundingRate");
  }

  async function openInterestInfo(symbol) {
    symbol = symOf(symbol);
    if (!forceDemo) {
      try {
        const d = await getJson(`${FUT}/openInterest?symbol=${symbol}`);
        return label({ symbol, openInterest: +d.openInterest }, "binance", "openInterest");
      } catch (e) {
        try {
          const d = await getJson(`${BYBIT}/market/tickers?category=linear&symbol=${symbol}`);
          if (!d || d.retCode !== 0 || !d.result.list.length) throw new Error("Bybit OI");
          return label({ symbol, openInterest: +d.result.list[0].openInterest }, "bybit", "openInterest");
        } catch (e2) {
          try {
            const d = await getJson(`${OKX}/public/open-interest?instType=SWAP&instId=${okxInst(symbol, "futures")}`);
            if (!d || d.code !== "0" || !d.data.length) throw new Error("OKX OI");
            return label({ symbol, openInterest: +d.data[0].oiCcy / okxScale(symbol).mult }, "okx", "openInterest");
          } catch (e3) { /* demo below */ }
        }
      }
    }
    return label({ symbol, openInterest: 12000 + hash01(symbol + ":oi") * 90000,
      demo: true }, "demo", "openInterest");
  }
  /* Bare-number OI: null when only simulated OI exists, so an
     invented number can never be shown as real (audit A10b).
     Use openInterestInfo() when the labeled demo value is wanted. */
  async function openInterest(symbol) {
    const info = await openInterestInfo(symbol);
    return info.source === "demo" ? null : info.openInterest;
  }

  /* ---------------- market caps (CoinGecko) ---------------- */
  /* marketCaps(): {SYMBOL: {marketCap, price, rank, id, name}} for the
     top ~1000 coins, cached 10 min. Returns null on failure (with no
     stale cache) so callers can hide cap-based UI honestly. Duplicate
     symbols keep the largest market cap. */
  async function marketCaps(opts = {}) {
    const cacheKey = "marketCaps";
    if (forceDemo) return null;
    if (!opts.noCache) { const hit = cacheGet(cacheKey); if (hit) return hit; }
    try {
      const pages = opts.pages || 4;
      const map = {};
      for (let page = 1; page <= pages; page++) {
        const d = await getJson(
          `${CG}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${page}`,
          15000);
        if (!Array.isArray(d)) throw new Error("CoinGecko shape");
        for (const c of d) {
          const sym = String(c.symbol || "").toUpperCase();
          if (!sym || !(c.market_cap > 0)) continue;
          if (!map[sym] || c.market_cap > map[sym].marketCap) {
            map[sym] = {
              marketCap: c.market_cap, price: c.current_price,
              rank: c.market_cap_rank, id: c.id, name: c.name
            };
          }
        }
        if (d.length < 250) break;
      }
      if (!Object.keys(map).length) throw new Error("CoinGecko empty");
      map.stale = false;
      label(map, "coingecko", "marketCaps");
      cacheSet(cacheKey, map, 600000);
      cacheSet(cacheKey + ":stale", map, 86400000);
      return map;
    } catch (e) {
      const stale = cacheGet(cacheKey + ":stale");
      if (stale) { stale.stale = true;
        lastSources.marketCaps = { source: "coingecko-stale", at: Date.now() }; return stale; }
      lastSources.marketCaps = { source: "unavailable", at: Date.now() };
      return null;
    }
  }
  /* Market cap for a trading symbol, handling 1000PEPE-style contracts
     (cap is the underlying coin's cap; price is scaled by 1000). */
  function marketCapFor(caps, symbol) {
    if (!caps) return null;
    const base = baseOf(symbol);
    if (caps[base]) return caps[base];
    const m = base.match(/^(\d+)([A-Z].*)$/);
    if (m && caps[m[2]]) return caps[m[2]];
    return null;
  }

  /* ---------------- fast hero feed + ticker strip (v4.1) ----------------
   * heroFeed(symbol, opts{timeoutMs}) — ONE venue at a time, canonical
   * order Bybit -> OKX -> Binance (perpetual/linear books, matching the
   * reference hero). Returns on the FIRST venue that answers; never
   * waits for the slowest. Per-venue timeout default 2000ms, clamped
   * to <=2500ms. After a venue succeeds for a symbol it is tried first
   * on the next poll (so a geo-blocked Bybit does not add its timeout
   * to every tick for visitors who can only reach OKX/Binance); the
   * remaining venues keep canonical order. Within a venue, ticker +
   * book run in parallel; funding/OI/contract-size are best-effort
   * auxiliaries waited on for at most 350ms past the primary and
   * degrade to null, never blocking
   * or failing the hero. No jitter is added anywhere in this path.
   *
   * Result: { venue:"bybit"|"okx"|"binance"|"demo", source:venue,
   *   symbol, lastPrice (full precision), priceChangePercent (percent
   *   units, 1.23 = +1.23%), fundingRate (fraction, 0.0001 = 0.01%,
   *   or null), openInterest (USD, or null), volume24h (USD/quote),
   *   bestBid, bestAsk, mid, spread, spreadPct,
   *   bids/asks: [[price, qtyBase]...] top 50 best-first,
   *   bidQty, askQty (sums over returned levels), bidPct/askPct
   *   (0-100), qtyUnit:"base"|"contracts", ts (receipt ms), venueTs,
   *   stale:false, ageMs:0, demo:false }
   * On transient failure of every venue: last-good copy with
   * stale:true + ageMs (demo:false). Demo (demo:true, venue:"demo",
   * fundingRate/openInterest null) only when no venue has EVER
   * succeeded for that symbol, or forceDemo is on.
   *
   * tickerStrip(symbols, opts{timeoutMs}) — [{symbol, lastPrice,
   * priceChangePercent, venue, demo}] in requested order (symbols a
   * venue does not list are omitted) from ONE request to ONE venue,
   * same venue order/timeout/stickiness. Array carries .source/.venue/
   * .ts/.stale/.ageMs/.demo. Last-good strip on failure (stale:true);
   * demo rows only if never succeeded. Default symbols: 10 majors. */
  const HERO_ORDER = ["bybit", "okx", "binance"];
  const heroLastGood = new Map();   /* symbol -> result */
  const heroPreferred = new Map();  /* symbol -> venue (persisted: sticky
     across reloads so funding/OI/volume scale does not silently jump) */
  try {
    const saved = JSON.parse((typeof localStorage !== "undefined" &&
      localStorage.getItem("fft_hero_venue")) || "null");
    if (saved && saved.symbol && HERO_ORDER.includes(saved.venue))
      heroPreferred.set(saved.symbol, saved.venue);
  } catch (e) {}
  const okxCtVal = new Map();       /* instId -> {ctVal, ctValCcy} */
  let stripLastGood = null;         /* {key, rows, venue, ts} */
  let stripPreferred = null;
  const STRIP_DEFAULT = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT",
    "DOGEUSDT", "ADAUSDT", "LINKUSDT", "AVAXUSDT", "NEARUSDT"];

  const heroTimeout = opts =>
    Math.max(50, Math.min(2500, (opts && opts.timeoutMs) || 2000));
  const venueOrder = preferred => preferred
    ? [preferred, ...HERO_ORDER.filter(v => v !== preferred)]
    : HERO_ORDER.slice();
  const numOrNull = v => { const n = +v; return isFinite(n) ? n : null; };

  function normLevels(raw, isBid, qtyScale = 1, priceScale = 1) {
    if (!Array.isArray(raw)) return [];
    const merged = new Map();
    raw.forEach(x => {
      const px = +x[0] * priceScale, q = +x[1] * qtyScale;
      if (isFinite(px) && isFinite(q) && px > 0 && q > 0)
        merged.set(px, (merged.get(px) || 0) + q);
    });
    return Array.from(merged.entries())
      .sort((a, b) => isBid ? b[0] - a[0] : a[0] - b[0])
      .slice(0, 50);
  }
  function heroResult(f) {
    const bids = f.bids, asks = f.asks;
    if (!(f.lastPrice > 0) || !bids.length || !asks.length)
      throw new Error("hero: incomplete " + f.venue + " payload");
    const bestBid = bids[0][0], bestAsk = asks[0][0];
    /* Crossed book = bad venue payload: reject so the next venue /
       stale / labeled demo serves instead (audit A7). Locked
       (bid==ask) is kept and flagged, spread honestly 0. */
    if (bestBid > bestAsk) throw new Error("hero: crossed book " + f.venue);
    const bidQty = bids.reduce((a, x) => a + x[1], 0);
    const askQty = asks.reduce((a, x) => a + x[1], 0);
    const mid = (bestBid + bestAsk) / 2;
    return {
      venue: f.venue, source: f.venue, symbol: f.symbol,
      lastPrice: f.lastPrice, priceChangePercent: f.priceChangePercent,
      fundingRate: f.fundingRate != null ? f.fundingRate : null,
      openInterest: f.openInterest != null ? f.openInterest : null,
      volume24h: f.volume24h != null ? f.volume24h : null,
      bestBid, bestAsk, mid, spread: bestAsk - bestBid,
      spreadPct: mid > 0 ? (bestAsk - bestBid) / mid * 100 : null,
      bids, asks, bidQty, askQty,
      bidPct: bidQty + askQty > 0 ? bidQty / (bidQty + askQty) * 100 : null,
      askPct: bidQty + askQty > 0 ? askQty / (bidQty + askQty) * 100 : null,
      qtyUnit: f.qtyUnit || "base", market: "futures",
      crossed: false, locked: bestBid === bestAsk,
      ts: Date.now(), venueTs: f.venueTs || null,
      stale: false, ageMs: 0, demo: f.venue === "demo"
    };
  }
  const auxJson = (url, timeoutMs) =>
    getJson(url, Math.min(timeoutMs, 1500)).catch(() => null);
  /* Auxiliaries (funding/OI/ctVal) start in parallel with the primary
     ticker+book, but the hero waits at most 350ms past the primary
     for them — a slow auxiliary degrades to null for this poll
     instead of delaying first paint. Late ctVal still lands in cache
     via its .then handler. */
  const auxGrace = auxDone => Promise.race([
    auxDone, new Promise(r => setTimeout(r, 350))
  ]);

  async function heroBybit(symbol, timeoutMs) {
    const [tick, book] = await Promise.all([
      getJson(`${BYBIT}/market/tickers?category=linear&symbol=${symbol}`, timeoutMs),
      getJson(`${BYBIT}/market/orderbook?category=linear&symbol=${symbol}&limit=50`, timeoutMs)
    ]);
    if (!tick || tick.retCode !== 0 || !tick.result || !tick.result.list.length)
      throw new Error("Bybit hero ticker: " + ((tick && tick.retMsg) || "shape"));
    if (!book || book.retCode !== 0 || !book.result) throw new Error("Bybit hero book");
    const t = tick.result.list[0];
    return heroResult({
      venue: "bybit", symbol, lastPrice: +t.lastPrice,
      priceChangePercent: +t.price24hPcnt * 100,
      fundingRate: numOrNull(t.fundingRate),
      openInterest: numOrNull(t.openInterestValue), /* already USD */
      volume24h: numOrNull(t.turnover24h),
      bids: normLevels(book.result.b, true), asks: normLevels(book.result.a, false),
      venueTs: numOrNull(tick.result.time) || numOrNull(book.result.ts)
    });
  }
  async function heroOkx(symbol, timeoutMs) {
    const inst = okxInst(symbol, "futures");
    const aux = { funding: null, oi: null };
    const auxDone = Promise.all([
      auxJson(`${OKX}/public/funding-rate?instId=${inst}`, timeoutMs)
        .then(v => { aux.funding = v; }),
      auxJson(`${OKX}/public/open-interest?instType=SWAP&instId=${inst}`, timeoutMs)
        .then(v => { aux.oi = v; }),
      okxCtVal.has(inst) ? Promise.resolve()
        : auxJson(`${OKX}/public/instruments?instType=SWAP&instId=${inst}`, timeoutMs)
          .then(info => {
            if (info && info.code === "0" && info.data.length) {
              const ct = { ctVal: +info.data[0].ctVal, ctValCcy: info.data[0].ctValCcy };
              if (ct.ctVal > 0) okxCtVal.set(inst, ct);
            }
          })
    ]);
    const [tick, book] = await Promise.all([
      getJson(`${OKX}/market/ticker?instId=${inst}`, timeoutMs),
      getJson(`${OKX}/market/books?instId=${inst}&sz=50`, timeoutMs)
    ]);
    if (!tick || tick.code !== "0" || !tick.data.length) throw new Error("OKX hero ticker");
    if (!book || book.code !== "0" || !book.data.length) throw new Error("OKX hero book");
    await auxGrace(auxDone);
    const funding = aux.funding, oi = aux.oi;
    const t = tick.data[0], last = +t.last;
    /* OKX swap book size is in contracts; convert to base qty via
       ctVal (cached after first success). If ctVal is unknown the
       quantities stay in contracts and qtyUnit says so — bidPct is
       unaffected either way. */
    const ct = okxCtVal.get(inst) || null;
    const sc = okxScale(symbol).mult;
    const ctKnown = !!(ct && ct.ctValCcy === okxScale(symbol).base && ct.ctVal > 0);
    const scale = (ctKnown ? ct.ctVal : 1) / sc;
    const f = funding && funding.code === "0" && funding.data.length ? funding.data[0] : null;
    const o = oi && oi.code === "0" && oi.data.length ? oi.data[0] : null;
    return heroResult({
      venue: "okx", symbol, lastPrice: last * sc,
      priceChangePercent: +t.open24h > 0 ? (last / +t.open24h - 1) * 100 : null,
      fundingRate: f ? numOrNull(f.fundingRate) : null,
      openInterest: o ? (numOrNull(o.oiUsd) != null ? +o.oiUsd
        : numOrNull(o.oiCcy) != null ? +o.oiCcy * last : null) : null,
      volume24h: numOrNull(t.volCcy24h) != null ? +t.volCcy24h * last : null,
      bids: normLevels(book.data[0].bids, true, scale, sc),
      asks: normLevels(book.data[0].asks, false, scale, sc),
      /* ctVal==1 is still base qty (audit A7: 340/556 swaps). */
      qtyUnit: ctKnown ? "base" : "contracts",
      venueTs: numOrNull(t.ts)
    });
  }
  async function heroBinance(symbol, timeoutMs) {
    const aux = { prem: null, oi: null };
    const auxDone = Promise.all([
      auxJson(`${FUT}/premiumIndex?symbol=${symbol}`, timeoutMs)
        .then(v => { aux.prem = v; }),
      auxJson(`${FUT}/openInterest?symbol=${symbol}`, timeoutMs)
        .then(v => { aux.oi = v; })
    ]);
    const [tick, book] = await Promise.all([
      getJson(`${FUT}/ticker/24hr?symbol=${symbol}`, timeoutMs),
      getJson(`${FUT}/depth?symbol=${symbol}&limit=50`, timeoutMs)
    ]);
    if (!tick || !(+tick.lastPrice > 0)) throw new Error("Binance hero ticker");
    if (!book || !Array.isArray(book.bids) || !Array.isArray(book.asks))
      throw new Error("Binance hero book");
    await auxGrace(auxDone);
    const prem = aux.prem, oi = aux.oi;
    const last = +tick.lastPrice;
    return heroResult({
      venue: "binance", symbol, lastPrice: last,
      priceChangePercent: numOrNull(tick.priceChangePercent),
      fundingRate: prem ? numOrNull(prem.lastFundingRate) : null,
      openInterest: oi && numOrNull(oi.openInterest) != null
        ? +oi.openInterest * last : null, /* Binance OI is base qty */
      volume24h: numOrNull(tick.quoteVolume),
      bids: normLevels(book.bids, true), asks: normLevels(book.asks, false),
      venueTs: numOrNull(tick.closeTime)
    });
  }
  const HERO_FETCHERS = { bybit: heroBybit, okx: heroOkx, binance: heroBinance };

  function demoHero(symbol) {
    const t = demoTicker(symbol), d = demoDepth(symbol, 50);
    return heroResult({
      venue: "demo", symbol, lastPrice: t.lastPrice,
      priceChangePercent: t.priceChangePercent,
      fundingRate: null, openInterest: null, volume24h: t.quoteVolume,
      bids: normLevels(d.bids, true), asks: normLevels(d.asks, false)
    });
  }

  async function heroFeed(symbol, opts = {}) {
    symbol = symOf(symbol);
    if (!forceDemo) {
      const timeoutMs = heroTimeout(opts);
      for (const venue of venueOrder(heroPreferred.get(symbol))) {
        try {
          const result = await HERO_FETCHERS[venue](symbol, timeoutMs);
          heroLastGood.set(symbol, result);
          heroPreferred.set(symbol, venue);
          try { if (typeof localStorage !== "undefined")
            localStorage.setItem("fft_hero_venue",
              JSON.stringify({ symbol, venue })); } catch (e) {}
          persistSet("hero:" + symbol, result);
          return label(result, venue, "heroFeed");
        } catch (e) { /* next venue; first success wins */ }
      }
      const last = heroLastGood.get(symbol);
      if (last) {
        const staleCopy = { ...last, stale: true, ageMs: Date.now() - last.ts, demo: false };
        markStale("heroFeed", last.ts);
        return label(staleCopy, last.venue, "heroFeed");
      }
      const lg = persistGet("hero:" + symbol);
      if (lg && lg.value && lg.value.bids && lg.value.bids.length) {
        const staleCopy = { ...lg.value, stale: true,
          ageMs: Date.now() - lg.ts, demo: false };
        markStale("heroFeed", lg.ts);
        return label(staleCopy, lg.value.venue || "stale", "heroFeed");
      }
    }
    return label(demoHero(symbol), "demo", "heroFeed");
  }

  async function stripFromVenue(venue, wanted, timeoutMs) {
    const bySymbol = new Map();
    if (venue === "bybit") {
      const d = await getJson(`${BYBIT}/market/tickers?category=linear`, timeoutMs);
      if (!d || d.retCode !== 0 || !d.result || !Array.isArray(d.result.list))
        throw new Error("Bybit strip");
      for (const t of d.result.list)
        bySymbol.set(t.symbol, { lastPrice: +t.lastPrice, priceChangePercent: +t.price24hPcnt * 100 });
    } else if (venue === "okx") {
      const d = await getJson(`${OKX}/market/tickers?instType=SWAP`, timeoutMs);
      if (!d || d.code !== "0" || !Array.isArray(d.data)) throw new Error("OKX strip");
      for (const t of d.data) {
        if (!t.instId.endsWith("-USDT-SWAP")) continue;
        bySymbol.set(t.instId.split("-")[0] + "USDT", {
          lastPrice: +t.last,
          priceChangePercent: +t.open24h > 0 ? (+t.last / +t.open24h - 1) * 100 : null
        });
      }
    } else {
      const d = await getJson(`${FUT}/ticker/24hr`, timeoutMs);
      if (!Array.isArray(d)) throw new Error("Binance strip");
      for (const t of d)
        bySymbol.set(t.symbol, { lastPrice: +t.lastPrice, priceChangePercent: +t.priceChangePercent });
    }
    /* 1000x alias: OKX PEPE row serves 1000PEPEUSDT scaled (A5). */
    wanted.forEach(s => {
      const { mult, base } = okxScale(s);
      if (mult > 1 && !bySymbol.has(s) && bySymbol.has(base + "USDT")) {
        const r = bySymbol.get(base + "USDT");
        bySymbol.set(s, { lastPrice: r.lastPrice * mult,
          priceChangePercent: r.priceChangePercent });
      }
    });
    const rows = wanted
      .filter(s => bySymbol.has(s) && bySymbol.get(s).lastPrice > 0)
      .map(s => ({ symbol: s, ...bySymbol.get(s), venue, demo: false, market: "futures" }));
    if (!rows.length) throw new Error(venue + " strip: none of the requested symbols");
    return rows;
  }
  function stripResult(rows, venue, stale, ts) {
    rows.source = venue; rows.venue = venue; rows.ts = ts; rows.market = "futures";
    rows.stale = !!stale; rows.ageMs = stale ? Date.now() - ts : 0;
    rows.demo = venue === "demo";
    return rows;
  }
  async function tickerStrip(symbols, opts = {}) {
    const wanted = (Array.isArray(symbols) && symbols.length ? symbols : STRIP_DEFAULT)
      .map(symOf);
    const key = wanted.join(",");
    if (!forceDemo) {
      const timeoutMs = heroTimeout(opts);
      for (const venue of venueOrder(stripPreferred)) {
        try {
          const rows = await stripFromVenue(venue, wanted, timeoutMs);
          stripPreferred = venue;
          stripLastGood = { key, rows: rows.map(r => ({ ...r })), venue, ts: Date.now() };
          persistSet("strip:" + key, { rows: stripLastGood.rows, venue });
          return label(stripResult(rows, venue, false, stripLastGood.ts), venue, "tickerStrip");
        } catch (e) { /* next venue */ }
      }
      if (stripLastGood && stripLastGood.key === key) {
        const rows = stripLastGood.rows.map(r => ({ ...r }));
        markStale("tickerStrip", stripLastGood.ts);
        return label(stripResult(rows, stripLastGood.venue, true, stripLastGood.ts),
          stripLastGood.venue, "tickerStrip");
      }
      const lg = persistGet("strip:" + key);
      if (lg && lg.value && Array.isArray(lg.value.rows) && lg.value.rows.length) {
        const rows = lg.value.rows.map(r => ({ ...r }));
        markStale("tickerStrip", lg.ts);
        return label(stripResult(rows, lg.value.venue || "stale", true, lg.ts),
          lg.value.venue || "stale", "tickerStrip");
      }
    }
    const rows = wanted.map(s => {
      const t = demoTicker(s);
      return { symbol: s, lastPrice: t.lastPrice,
        priceChangePercent: t.priceChangePercent, venue: "demo", demo: true };
    });
    return label(stripResult(rows, "demo", false, Date.now()), "demo", "tickerStrip");
  }

  const api = {
    klines, depth, aggTrades, aggTradesRange, ticker24, allTickers24,
    heroFeed, tickerStrip,
    futuresMeta, fundingRate, openInterest, openInterestInfo,
    symbols, marketCaps, marketCapFor, rollingChange, rollingChanges,
    isDemo: () => demoMode,
    staleInfo: () => lastStale,
    onDemoChange: f => listeners.push(f),
    sources: () => ({ ...lastSources }),
    setForceDemo: v => { forceDemo = !!v; if (forceDemo) setDemo(true); },
    isForceDemo: () => forceDemo,
    clearCache: (opts) => {
      cache.clear(); lastStale = null;
      /* Tool Refresh keeps hero stickiness/last-good + ctVal cache:
         clearing those only adds latency, not freshness. */
      if (!(opts && opts.keepHero)) {
        heroLastGood.clear(); heroPreferred.clear(); okxCtVal.clear();
        stripLastGood = null; stripPreferred = null;
      }
    },
    BASE, TIMEFRAMES, TF_MS,
    _internals: {
      binanceKline, bybitKline, okxKline, aggregateKlines, candleStart, candleEnd,
      demoPriceAt, demoKlines, demoTicker, demoDepth, okxInst, okxScale,
      normDepthLevels, OKX_BAR, BYBIT_INTERVAL,
      HERO_ORDER, STRIP_DEFAULT
    }
  };

  global.FFT_API = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
