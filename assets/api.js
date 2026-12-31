/* FFT data layer — Binance public APIs (no keys). Every call falls back to a
   clearly-labeled deterministic demo dataset if the network/CORS/geo blocks it. */
(function () {
  "use strict";
  const SPOT = "https://api.binance.com/api/v3";
  const FUT = "https://fapi.binance.com/fapi/v1";
  let demoMode = false;
  const listeners = [];
  function setDemo(v) { if (v !== demoMode) { demoMode = v; listeners.forEach(f => f(v)); } }

  async function getJson(url, timeoutMs = 9000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }

  /* Deterministic pseudo-random generator so demo data is stable per symbol. */
  function seedRand(seedStr) {
    let h = 2166136261;
    for (const ch of seedStr) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h ^= h >>> 13; return ((h >>> 0) % 10000) / 10000; };
  }
  const BASE = { BTCUSDT: 97400, ETHUSDT: 3420, SOLUSDT: 214, BNBUSDT: 695, XRPUSDT: 2.35, DOGEUSDT: 0.32, ADAUSDT: 0.98, LINKUSDT: 22.4, AVAXUSDT: 38, NEARUSDT: 5.1, ARBUSDT: 0.82, OPUSDT: 1.75, INJUSDT: 21, SUIUSDT: 4.4, PEPEUSDT: 0.000018, WIFUSDT: 2.1, TAOUSDT: 480, RENDERUSDT: 7.2, FETUSDT: 1.35, ONDOUSDT: 1.32 };
  function demoKlines(symbol, interval, limit) {
    const rnd = seedRand(symbol + interval);
    let price = (BASE[symbol] || 100) * (0.82 + rnd() * 0.1);
    const stepMs = { "15m": 9e5, "1h": 36e5, "4h": 144e5, "1d": 864e5, "1w": 6048e5, "30m": 18e5 }[interval] || 36e5;
    const now = Date.now() - (Date.now() % stepMs), out = [];
    for (let i = limit - 1; i >= 0; i--) {
      const drift = Math.sin(i / 18) * 0.004 + (rnd() - 0.485) * 0.012;
      const open = price, close = price * (1 + drift);
      const high = Math.max(open, close) * (1 + rnd() * 0.004), low = Math.min(open, close) * (1 - rnd() * 0.004);
      out.push({ time: now - i * stepMs, open, high, low, close, volume: 500 + rnd() * 4500, quoteVolume: (500 + rnd() * 4500) * close, trades: 800 + Math.floor(rnd() * 4000), takerBuy: 0 });
      out[out.length - 1].takerBuy = out[out.length - 1].volume * (0.35 + rnd() * 0.3);
      price = close;
    }
    return out;
  }
  function demoDepth(symbol) {
    const mid = BASE[symbol] || 100, rnd = seedRand(symbol + "depth"), bids = [], asks = [];
    for (let i = 1; i <= 50; i++) {
      bids.push([mid * (1 - i * 0.0004), (rnd() * 2.4 + 0.05) * (i % 7 === 0 ? 4 : 1)]);
      asks.push([mid * (1 + i * 0.0004), (rnd() * 2.4 + 0.05) * (i % 9 === 0 ? 4 : 1)]);
    }
    return { bids, asks };
  }
  function demoTrades(symbol, n = 400) {
    const mid = BASE[symbol] || 100, rnd = seedRand(symbol + "trades" + Math.floor(Date.now() / 60000)), out = [];
    for (let i = 0; i < n; i++) out.push({ price: mid * (1 + (rnd() - 0.5) * 0.004), qty: rnd() * 1.8 + 0.001, time: Date.now() - (n - i) * 900, isBuyerMaker: rnd() > 0.52 });
    return out;
  }

  /* ---- OKX public fallback (used automatically if Binance is geo-blocked) ---- */
  const OKX = "https://www.okx.com/api/v5";
  const okxSym = s => s.replace(/USDT$/, "") + "-USDT";
  const okxBar = { "15m": "15m", "30m": "30m", "1h": "1H", "4h": "4H", "1d": "1D", "1w": "1W" };
  async function okxKlines(symbol, interval, limit) {
    const d = await getJson(`${OKX}/market/candles?instId=${okxSym(symbol)}&bar=${okxBar[interval] || "1H"}&limit=${Math.min(limit, 300)}`);
    if (d.code !== "0" || !d.data.length) throw new Error("OKX empty");
    return d.data.reverse().map(k => {
      const open=+k[1], high=+k[2], low=+k[3], close=+k[4], volume=+k[5];
      const buyShare = high > low ? Math.min(0.95, Math.max(0.05, (close - low) / (high - low))) : 0.5;
      return { time:+k[0], open, high, low, close, volume, quoteVolume:+k[7] || volume*close, trades:0, takerBuy: volume*buyShare };
    });
  }
  async function okxDepth(symbol) {
    const d = await getJson(`${OKX}/market/books?instId=${okxSym(symbol)}&sz=50`);
    if (d.code !== "0") throw new Error("OKX depth");
    return { bids: d.data[0].bids.map(x => [+x[0], +x[1]]), asks: d.data[0].asks.map(x => [+x[0], +x[1]]) };
  }
  async function okxTrades(symbol, limit) {
    const d = await getJson(`${OKX}/market/history-trades?instId=${okxSym(symbol)}&limit=${Math.min(limit, 500)}`);
    if (d.code !== "0") throw new Error("OKX trades");
    return d.data.reverse().map(t => ({ price:+t.px, qty:+t.sz, time:+t.ts, isBuyerMaker: t.side === "sell" }));
  }
  const okxTickerNorm = t => ({ symbol: t.instId.replace("-USDT-SWAP","USDT").replace("-USDT","USDT"),
    lastPrice:+t.last, priceChangePercent:(+t.last/+t.open24h-1)*100, quoteVolume:+t.volCcy24h,
    highPrice:+t.high24h, lowPrice:+t.low24h });
  async function okxTicker(symbol) {
    const d = await getJson(`${OKX}/market/ticker?instId=${okxSym(symbol)}`);
    if (d.code !== "0") throw new Error("OKX ticker");
    return okxTickerNorm(d.data[0]);
  }
  async function okxAllTickers(futures) {
    const d = await getJson(`${OKX}/market/tickers?instType=${futures ? "SWAP" : "SPOT"}`);
    if (d.code !== "0") throw new Error("OKX tickers");
    return d.data.filter(t => futures ? t.instId.endsWith("-USDT-SWAP") : t.instId.endsWith("-USDT")).map(okxTickerNorm);
  }

  const normKline = k => ({ time: k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5], quoteVolume: +k[7], trades: k[8], takerBuy: +k[9] });

  async function klines(symbol, interval = "1h", limit = 300, futures = false) {
    try {
      const d = await getJson(`${futures ? FUT : SPOT}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`);
      setDemo(false); return d.map(normKline);
    } catch (e) { try { const k = await okxKlines(symbol, interval, limit); setDemo(false); return k; }
      catch (e2) { setDemo(true); return demoKlines(symbol, interval, limit); } }
  }
  async function depth(symbol, limit = 50) {
    try {
      const d = await getJson(`${SPOT}/depth?symbol=${symbol}&limit=${limit}`);
      setDemo(false);
      return { bids: d.bids.map(x => [+x[0], +x[1]]), asks: d.asks.map(x => [+x[0], +x[1]]) };
    } catch (e) { try { const d2 = await okxDepth(symbol); setDemo(false); return d2; }
      catch (e2) { setDemo(true); return demoDepth(symbol); } }
  }
  async function aggTrades(symbol, limit = 500) {
    try {
      const d = await getJson(`${SPOT}/aggTrades?symbol=${symbol}&limit=${limit}`);
      setDemo(false);
      return d.map(t => ({ price: +t.p, qty: +t.q, time: t.T, isBuyerMaker: t.m }));
    } catch (e) { try { const t2 = await okxTrades(symbol, limit); setDemo(false); return t2; }
      catch (e2) { setDemo(true); return demoTrades(symbol, limit); } }
  }
  async function ticker24(symbol) {
    try { const d = await getJson(`${SPOT}/ticker/24hr?symbol=${symbol}`); setDemo(false); return d; }
    catch (e) { try { const t = await okxTicker(symbol); setDemo(false); return t; } catch (e2) {} setDemo(true); const k = demoKlines(symbol, "1h", 25); const last = k[k.length - 1].close, first = k[0].close;
      return { symbol, lastPrice: last, priceChangePercent: (last / first - 1) * 100, quoteVolume: k.reduce((a, c) => a + c.quoteVolume, 0), highPrice: Math.max(...k.map(c => c.high)), lowPrice: Math.min(...k.map(c => c.low)) }; }
  }
  async function allTickers24(futures = false) {
    try { const d = await getJson(`${futures ? FUT : SPOT}/ticker/24hr`); setDemo(false); return d; }
    catch (e) { try { const t = await okxAllTickers(futures); setDemo(false); return t; } catch (e2) {} setDemo(true); return Object.keys(BASE).map(s => { const k = demoKlines(s, "1h", 25); const last = k[k.length - 1].close;
      return { symbol: s, lastPrice: last, priceChangePercent: (last / k[0].close - 1) * 100, quoteVolume: k.reduce((a, c) => a + c.quoteVolume, 0) }; }); }
  }
  async function futuresMeta() { /* funding + mark price for all perps */
    try { const d = await getJson(`${FUT}/premiumIndex`); setDemo(false); return d; }
    catch (e) { setDemo(true); return Object.keys(BASE).map(s => ({ symbol: s, lastFundingRate: (seedRand(s)() - 0.5) * 0.001, markPrice: BASE[s] })); }
  }
  async function openInterest(symbol) {
    try { const d = await getJson(`${FUT}/openInterest?symbol=${symbol}`); setDemo(false); return +d.openInterest; }
    catch (e) { setDemo(true); return 12000 + seedRand(symbol)() * 90000; }
  }

  async function aggTradesRange(symbol, startTime, endTime, limit = 1000) {
    try {
      const d = await getJson(`${SPOT}/aggTrades?symbol=${symbol}&startTime=${startTime}&endTime=${endTime}&limit=${limit}`);
      setDemo(false);
      return d.map(t => ({ price: +t.p, qty: +t.q, time: t.T, isBuyerMaker: t.m }));
    } catch (e) {
      try { const t2 = await okxTrades(symbol, limit); setDemo(false); return t2.filter(t => t.time >= startTime && t.time <= endTime); }
      catch (e2) { setDemo(true); return demoTrades(symbol, limit).filter(t => t.time >= startTime - 3600e3); }
    }
  }

  window.FFT_API = { klines, depth, aggTrades, aggTradesRange, ticker24, allTickers24, futuresMeta, openInterest,
    isDemo: () => demoMode, onDemoChange: f => listeners.push(f), BASE };
})();
