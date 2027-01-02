/* Faizan Faisal Trades — 17 tools (v4).
   Every control is wired; approximations and data limits are labeled in
   the UI and in each tool's guide. Green = aggressive buying, PURPLE =
   aggressive selling in footprint / order-flow contexts.

   Contracts (Builder A/B): FFT_IND / FFT_API / FFT_EXCHANGES / FFT_SECTORS
   are used when present; every call is defensive with a correct local
   fallback so a missing/older function degrades honestly, never breaks. */
(function () {
  "use strict";
  const I = window.FFT_IND || {}, A = window.FFT_API || {}, CFG = window.FFT_CONFIG || {};
  const CH = window.FFT_CHARTS;
  const X = () => window.FFT_EXCHANGES || null;
  const NEW_API = typeof A.symbols === "function";       /* opts-object klines etc. */
  const NEW_IND = !!(I.cipherB || I.swingPivots || I.median);
  const PURPLE = "var(--sell-purple,#a855f7)";
  const GREEN = "var(--green,#16c784)", RED = "var(--red,#ea3943)";
  const AMBER = "var(--amber,#f5b544)", ACCENT = "var(--accent,#22d3ee)";

  /* ---------------- formatting ---------------- */
  const fmt = (n, d) => {
    if (n === null || n === undefined || !fin(n)) return "—";
    const a = Math.abs(n);
    const dec = d !== undefined ? d : a >= 100 ? 1 : a >= 10 ? 2 : a >= 0.1 ? 4 : 8;
    return (+n).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  };
  const pct = (n, d) => (n === null || n === undefined || !fin(n)) ? "—"
    : (n >= 0 ? "+" : "") + (+n).toFixed(d === undefined ? 2 : d) + "%";
  const usd = n => (n === null || n === undefined || !fin(n)) ? "—"
    : (n < 0 ? "-$" : "$") + CH.fmtCompact(Math.abs(n));
  const cls = n => n === null || n === undefined || !fin(n) ? "" : n >= 0 ? "pos" : "neg";
  const esc = s => String(s === null || s === undefined ? "" : s)
    .replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tstr = ts => new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const dstr = ts => new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
  const dtstr = ts => dstr(ts) + " " + tstr(ts);
  /* Null-safe finite check: global isFinite on null / empty string is
     both true, which silently turned missing values into 0 (takerBuy,
     sector changes, votes). fin() accepts numbers/numeric strings. */
  const fin = v => (typeof v === "number" ||
    (typeof v === "string" && v.trim() !== "")) && Number.isFinite(+v);

  const TFS = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h", "6h", "12h", "1d", "3d", "1w", "1M"];
  const TF_MS = { "1m": 6e4, "3m": 18e4, "5m": 3e5, "15m": 9e5, "30m": 18e5, "1h": 36e5,
    "2h": 72e5, "4h": 144e5, "6h": 216e5, "12h": 432e5, "1d": 864e5, "3d": 2592e5,
    "1w": 6048e5, "1M": 2592e6 };

  /* ---------------- local indicator fallbacks (correct formulas) ------- */
  const closes = k => k.map(c => +c.close);
  function emaTV(values, period) { /* TradingView: SMA seed, null warmup */
    const out = new Array(values.length).fill(null);
    if (values.length < period) return out;
    let seed = 0;
    for (let i = 0; i < period; i++) seed += values[i];
    let prev = seed / period;
    out[period - 1] = prev;
    const k = 2 / (period + 1);
    for (let i = period; i < values.length; i++) {
      if (!fin(values[i])) { out[i] = prev; continue; }
      prev = values[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }
  function smaN(values, period) {
    const out = new Array(values.length).fill(null);
    let sum = 0;
    for (let i = 0; i < values.length; i++) {
      sum += values[i] || 0;
      if (i >= period) sum -= values[i - period] || 0;
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }
  function rsiW(values, period) {
    period = period || 14;
    const out = new Array(values.length).fill(null);
    if (values.length < period + 1) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) { const d = values[i] - values[i - 1]; if (d > 0) gain += d; else loss -= d; }
    gain /= period; loss /= period;
    out[period] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    for (let i = period + 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      gain = (gain * (period - 1) + Math.max(d, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
    return out;
  }
  function atrW(klines, period) { /* Wilder RMA of true range */
    period = period || 14;
    const out = new Array(klines.length).fill(null);
    if (klines.length < period + 1) return out;
    const tr = i => i === 0 ? klines[0].high - klines[0].low
      : Math.max(klines[i].high - klines[i].low,
          Math.abs(klines[i].high - klines[i - 1].close),
          Math.abs(klines[i].low - klines[i - 1].close));
    let prev = 0;
    for (let i = 1; i <= period; i++) prev += tr(i);
    prev /= period;
    out[period] = prev;
    for (let i = period + 1; i < klines.length; i++) {
      prev = (prev * (period - 1) + tr(i)) / period;
      out[i] = prev;
    }
    return out;
  }
  function obvL(klines) {
    const out = [0];
    for (let i = 1; i < klines.length; i++)
      out.push(out[i - 1] + Math.sign(klines[i].close - klines[i - 1].close) * klines[i].volume);
    return out;
  }
  function vwapSeries(klines, fromIndex) {
    let pv = 0, vol = 0; const out = [];
    for (let i = 0; i < klines.length; i++) {
      if (i >= (fromIndex || 0)) {
        const tp = (klines[i].high + klines[i].low + klines[i].close) / 3;
        pv += tp * klines[i].volume; vol += klines[i].volume;
      }
      out.push(vol ? pv / vol : null);
    }
    return out;
  }
  const vwapValue = klines => {
    let pv = 0, vol = 0;
    klines.forEach(c => { pv += (c.high + c.low + c.close) / 3 * c.volume; vol += c.volume; });
    return vol ? pv / vol : null;
  };
  /* Volume profile: volume spread across spanned bins, buy/sell split from
     taker-buy share, 70% value area expanded two rows at a time (Market
     Profile convention), HVN/LVN local extrema, dual-POC detection. */
  function volumeProfileL(klines, rows) {
    rows = rows || 48;
    if (!klines.length) return { bins: [], poc: null, vah: null, val: null, hvn: [], lvn: [], dualPoc: null, total: 0 };
    const lo = Math.min.apply(null, klines.map(c => c.low));
    const hi = Math.max.apply(null, klines.map(c => c.high));
    const step = (hi - lo) / rows || 1;
    const vol = new Array(rows).fill(0), buy = new Array(rows).fill(0);
    let buySellKnown = true;
    for (const c of klines) {
      const a = Math.max(0, Math.floor((c.low - lo) / step));
      const b = Math.min(rows - 1, Math.floor((c.high - lo) / step));
      const share = c.volume / (b - a + 1);
      /* Unknown taker split stays unknown — no fabricated 50/50. */
      const buyShare = c.volume > 0 && fin(c.takerBuy)
        ? Math.min(1, Math.max(0, c.takerBuy / c.volume)) : null;
      if (buyShare === null) buySellKnown = false;
      for (let i = a; i <= b; i++) { vol[i] += share; if (buyShare !== null) buy[i] += share * buyShare; }
    }
    const total = vol.reduce((x, y) => x + y, 0);
    let pocIdx = 0;
    vol.forEach((v, i) => { if (v > vol[pocIdx]) pocIdx = i; });
    let up = pocIdx, down = pocIdx, acc = vol[pocIdx];
    while (acc < total * 0.7 && (up < rows - 1 || down > 0)) {
      const upSum = (up + 1 < rows ? vol[up + 1] : 0) + (up + 2 < rows ? vol[up + 2] : 0);
      const downSum = (down - 1 >= 0 ? vol[down - 1] : 0) + (down - 2 >= 0 ? vol[down - 2] : 0);
      if (upSum >= downSum && up < rows - 1) { up = Math.min(rows - 1, up + 2); acc += upSum; }
      else if (down > 0) { down = Math.max(0, down - 2); acc += downSum; }
      else break;
    }
    const bins = vol.map((v, i) => ({ price: lo + step * (i + 0.5), low: lo + step * i,
      high: lo + step * (i + 1), volume: v,
      buyVolume: buySellKnown ? buy[i] : null,
      sellVolume: buySellKnown ? v - buy[i] : null }));
    const hvn = [], lvn = [];
    for (let i = 1; i < rows - 1; i++) {
      if (vol[i] > vol[i - 1] && vol[i] >= vol[i + 1] && vol[i] > total / rows * 1.4 && i !== pocIdx) hvn.push(bins[i].price);
      if (vol[i] < vol[i - 1] && vol[i] <= vol[i + 1] && vol[i] < total / rows * 0.45 && vol[i] > 0) lvn.push(bins[i].price);
    }
    let dualPoc = null, bestSecond = 0;
    for (let i = 0; i < rows; i++) {
      if (Math.abs(i - pocIdx) < rows * 0.18) continue;
      if (vol[i] > bestSecond && vol[i] >= vol[pocIdx] * 0.62 &&
          (i === 0 || vol[i] >= vol[i - 1]) && (i === rows - 1 || vol[i] >= vol[i + 1])) {
        bestSecond = vol[i]; dualPoc = bins[i].price;
      }
    }
    return { bins, poc: bins[pocIdx].price, vah: lo + step * (up + 1), val: lo + step * down,
      hvn, lvn, dualPoc, total, buySellKnown };
  }
  /* ZigZag swing pivots: reversal must exceed mult × ATR(14). Confirmed
     pivots only (last extreme is provisional and flagged). */
  function swingPivotsL(klines, mult) {
    mult = mult || 2.5;
    if (klines.length < 20) return [];
    const atr = atrW(klines, 14);
    const pivots = [];
    let dir = 0, extI = 0, extP = klines[0].close;
    for (let i = 1; i < klines.length; i++) {
      const a = atr[i] || atr[atr.length - 1] || (klines[i].high - klines[i].low);
      const thresh = mult * a;
      if (dir >= 0 && klines[i].high > extP) { extP = klines[i].high; extI = i; }
      if (dir <= 0 && klines[i].low < extP) { extP = klines[i].low; extI = i; }
      if (dir >= 0 && extP - klines[i].low > thresh && extI < i) {
        pivots.push({ i: extI, price: extP, type: "high", time: klines[extI].time });
        dir = -1; extP = klines[i].low; extI = i;
      } else if (dir <= 0 && klines[i].high - extP > thresh && extI < i) {
        pivots.push({ i: extI, price: extP, type: "low", time: klines[extI].time });
        dir = 1; extP = klines[i].high; extI = i;
      }
    }
    if (pivots.length && extI > pivots[pivots.length - 1].i)
      pivots.push({ i: extI, price: extP, type: dir >= 0 ? "high" : "low", time: klines[extI].time, provisional: true });
    return pivots;
  }
  function fibLevelsL(swing) { /* swing {high, low, direction} */
    const range = swing.high - swing.low, up = swing.direction === "up";
    return [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.786, 1].map(r => ({
      ratio: r, price: up ? swing.high - range * r : swing.low + range * r }));
  }
  function lastSwing(klines, mult) {
    const piv = swingPivotsL(klines, mult).filter(p => !p.provisional);
    if (piv.length >= 2) {
      const a = piv[piv.length - 2], b = piv[piv.length - 1];
      return { high: Math.max(a.price, b.price), low: Math.min(a.price, b.price),
        direction: b.type === "high" ? "up" : "down", from: a, to: b, pivots: piv };
    }
    const s = klines.slice(-120);
    const hi = Math.max.apply(null, s.map(c => c.high)), lo = Math.min.apply(null, s.map(c => c.low));
    const hiI = s.findIndex(c => c.high === hi), loI = s.findIndex(c => c.low === lo);
    return { high: hi, low: lo, direction: loI < hiI ? "up" : "down", pivots: piv };
  }
  /* VuManChu Cipher B: WaveTrend (9/12/3 on HLC3) + money flow
     SMA((C−O)/(H−L)×150, 60) − 2.5. Dots only on crosses beyond ±53. */
  function cipherBL(klines) {
    const ap = klines.map(c => (c.high + c.low + c.close) / 3);
    const esa = emaTV(ap, 9);
    const dev = ap.map((v, i) => esa[i] === null ? null : Math.abs(v - esa[i]));
    const d = emaTV(dev.map(v => v === null ? 0 : v), 9);
    const ci = ap.map((v, i) => (esa[i] === null || !d[i]) ? null : (v - esa[i]) / (0.015 * d[i]));
    const wt1 = emaTV(ci.map(v => v === null ? 0 : v), 12)
      .map((v, i) => ci[i] === null && i < 30 ? null : v);
    const wt2 = smaN(wt1.map(v => v === null ? 0 : v), 3)
      .map((v, i) => wt1[i] === null ? null : v);
    const rawMf = klines.map(c => (c.high - c.low) > 0 ? (c.close - c.open) / (c.high - c.low) * 150 : 0);
    const moneyFlow = smaN(rawMf, 60).map(v => v === null ? null : v - 2.5);
    const dots = [];
    for (let i = 1; i < klines.length; i++) {
      if (wt1[i] === null || wt2[i] === null || wt1[i - 1] === null || wt2[i - 1] === null) continue;
      const pd = wt1[i - 1] - wt2[i - 1], dd = wt1[i] - wt2[i];
      if (pd <= 1e-9 && dd > 1e-9 && wt1[i] <= -53) dots.push({ i, up: true });
      else if (pd >= -1e-9 && dd < -1e-9 && wt1[i] >= 53) dots.push({ i, up: false });
    }
    return { wt1, wt2, moneyFlow, dots };
  }
  const medianL = a => {
    const v = a.filter(fin).slice().sort((x, y) => x - y);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  };
  function capWeighted(items, key, weightOf, cap) {
    const rows = items.filter(x => fin(x[key]));
    if (!rows.length) return null;
    let ws = rows.map(x => Math.max(0, weightOf(x) || 0));
    if (ws.every(w => w === 0)) ws = rows.map(() => 1);
    const c = cap || 0.20;
    for (let iter = 0; iter < 30; iter++) {
      const tot = ws.reduce((a, w) => a + w, 0) || 1;
      ws = ws.map(w => w / tot);
      const over = ws.map((w, i) => w > c ? i : -1).filter(i => i >= 0);
      if (!over.length) break;
      let excess = 0;
      over.forEach(i => { excess += ws[i] - c; ws[i] = c; });
      const under = ws.map((w, i) => w < c ? i : -1).filter(i => i >= 0);
      if (!under.length) break;
      const underTot = under.reduce((a, i) => a + ws[i], 0) || 1;
      under.forEach(i => { ws[i] += excess * (ws[i] / underTot); });
    }
    const tot = ws.reduce((a, w) => a + w, 0) || 1;
    return rows.reduce((a, x, i) => a + (ws[i] / tot) * x[key], 0);
  }
  const barStatsL = klines => klines.map(c => {
    const buy = fin(c.takerBuy) ? c.takerBuy : null;
    const delta = buy === null ? null : 2 * buy - c.volume;
    return { time: c.time, volume: c.volume, buyVol: buy,
      sellVol: buy === null ? null : c.volume - buy, delta,
      pctDelta: delta === null || !c.volume ? null : delta / c.volume * 100 };
  });
  const lastVal = arr => { for (let i = arr.length - 1; i >= 0; i--) if (fin(arr[i])) return arr[i]; return null; };
  const prevVal = arr => { let seen = 0; for (let i = arr.length - 1; i >= 0; i--) if (fin(arr[i])) { if (++seen === 2) return arr[i]; } return null; };

  /* indicator facade: prefer Builder A's verified impl, else local */
  const ind = {
    closes,
    ema: (v, p) => NEW_IND && I.ema ? I.ema(v, p) : emaTV(v, p),
    sma: (v, p) => NEW_IND && I.sma ? I.sma(v, p) : smaN(v, p),
    rsi: (v, p) => NEW_IND && I.rsi ? I.rsi(v, p || 14) : rsiW(v, p || 14),
    atr: (k, p) => NEW_IND && I.atr ? I.atr(k, p || 14) : atrW(k, p || 14),
    obv: k => NEW_IND && I.obv ? I.obv(k) : obvL(k),
    anchoredVwap: (k, i) => NEW_IND && I.anchoredVwap ? I.anchoredVwap(k, i) : vwapSeries(k, i),
    volumeProfile: (k, rows) => normalizeProfile(NEW_IND && I.volumeProfile ? I.volumeProfile(k, rows) : volumeProfileL(k, rows), k),
    swingPivots: (k, m) => normalizePivots(NEW_IND && I.swingPivots ? I.swingPivots(k, { mode: "zigzag", atrMult: m || 2.5 }) : swingPivotsL(k, m), k),
    cipherB: k => normalizeCipher(NEW_IND && I.cipherB ? I.cipherB(k) : cipherBL(k)),
    median: a => NEW_IND && I.median ? I.median(a.filter(fin)) : medianL(a),
    barStats: k => (NEW_IND && I.barStats ? I.barStats(k) : barStatsL(k)).map(s => ({
      time: s.time, volume: s.volume, delta: s.delta,
      buyVol: s.buyVol !== undefined ? s.buyVol : s.buyVolume,
      sellVol: s.sellVol !== undefined ? s.sellVol : s.sellVolume,
      pctDelta: s.pctDelta !== undefined ? s.pctDelta : s.deltaPct })),
    positionSize: (p, r, s) => I.positionSize ? I.positionSize(p, r, s)
      : (!(p > 0) || !(r > 0) || !(s > 0) ? { riskUsd: 0, positionUsd: 0 }
        : { riskUsd: p * r / 100, positionUsd: (p * r / 100) / (s / 100) }),
    confluenceScore: checks => I.confluenceScore ? I.confluenceScore(checks) : checks.filter(Boolean).length
  };
  function normalizeProfile(vp, klines) {
    if (!vp || !vp.bins || !vp.bins.length) return volumeProfileL(klines || [], 48);
    const bins = vp.bins.map(b => ({
      price: +b.price, volume: +b.volume || 0,
      low: fin(b.low) ? +b.low : +b.price, high: fin(b.high) ? +b.high : +b.price,
      buyVolume: fin(b.buyVolume) ? +b.buyVolume : (fin(b.buy) ? +b.buy : null),
      sellVolume: fin(b.sellVolume) ? +b.sellVolume : (fin(b.sell) ? +b.sell : null)
    })).sort((a, b) => a.price - b.price);
    /* fill missing low/high from neighbours */
    bins.forEach((b, i) => {
      if (b.low === b.price && bins[i - 1]) b.low = (b.price + bins[i - 1].price) / 2;
      if (b.high === b.price && bins[i + 1]) b.high = (b.price + bins[i + 1].price) / 2;
    });
    const priceOf = v => v === null || v === undefined ? null : (typeof v === "object" ? +v.price : +v);
    return { bins, poc: vp.poc, vah: vp.vah, val: vp.val,
      hvn: (vp.hvn || []).map(priceOf).filter(fin),
      lvn: (vp.lvn || []).map(priceOf).filter(fin),
      dualPoc: priceOf(vp.dualPoc),
      buySellKnown: vp.buySellKnown !== undefined ? !!vp.buySellKnown
        : bins.every(b => fin(b.buyVolume)),
      total: vp.total || bins.reduce((a, b) => a + b.volume, 0) };
  }
  function normalizePivots(piv, klines) {
    if (!Array.isArray(piv)) return swingPivotsL(klines, 2.5);
    return piv.map(p => ({
      i: p.i !== undefined ? p.i : (p.index !== undefined ? p.index : -1),
      price: +p.price,
      type: (p.type === "high" || p.kind === "high" || p.isHigh) ? "high" : "low",
      time: p.time || (klines[p.i] ? klines[p.i].time : null),
      provisional: p.provisional !== undefined ? !!p.provisional : p.confirmed === false
    })).filter(p => fin(p.price));
  }
  function normalizeCipher(cb) {
    if (!cb) return { wt1: [], wt2: [], moneyFlow: [], dots: [] };
    let dots = [];
    if (Array.isArray(cb.dots) && cb.dots.length && (typeof cb.dots[0] === "string" || cb.dots[0] === null)) {
      cb.dots.forEach((d, i) => { if (d === "buy" || d === "sell") dots.push({ i, up: d === "buy" }); });
    } else {
      dots = (cb.dots || []).map(d => ({
        i: d.i !== undefined ? d.i : d.index,
        up: d.up !== undefined ? !!d.up : (d.side === "buy" || d.type === "buy" || d.bullish)
      })).filter(d => fin(d.i));
    }
    return { wt1: cb.wt1 || [], wt2: cb.wt2 || [],
      moneyFlow: cb.moneyFlow || cb.mfi || [], dots };
  }

  /* ---------------- data layer (defensive, cached) ---------------- */
  const cache = new Map();
  async function cached(key, ttl, fn) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < ttl) return hit.v;
    const v = await fn();
    cache.set(key, { t: Date.now(), v });
    if (cache.size > 600) cache.delete(cache.keys().next().value);
    return v;
  }
  const normK = k => ({ time: +k.time, open: +k.open, high: +k.high, low: +k.low,
    close: +k.close, volume: +k.volume || 0, quoteVolume: +k.quoteVolume || 0,
    trades: k.trades || 0, takerBuy: fin(k.takerBuy) ? +k.takerBuy : null,
    confirmed: k.confirmed });
  async function K(symbol, tf, limit, market, endTime) {
    limit = limit || 300; market = market || "spot";
    const key = ["k", symbol, tf, limit, market, endTime || ""].join("|");
    return cached(key, 25000, async () => {
      let rows;
      if (NEW_API) rows = await A.klines(symbol, tf, limit, { market, endTime });
      else rows = await A.klines(symbol, tf, limit, market === "futures");
      const out = (rows || []).map(normK).filter(c => fin(c.close) && c.close > 0)
        .sort((a, b) => a.time - b.time);
      /* Per-result source (audit B-H3): demo labeling must come from
         this tool's own data, not a global last-write flag. */
      out.source = rows && rows.source; out.market = market;
      out.demo = out.source === "demo";
      return out;
    });
  }
  async function tickers(market, force) {
    market = market || "spot";
    const load = async () => {
      let rows;
      if (NEW_API) rows = await A.allTickers24(market, force ? { noCache: true } : undefined);
      else rows = await A.allTickers24(market === "futures");
      const out = (rows || []).map(t => ({ symbol: t.symbol, lastPrice: +t.lastPrice,
        priceChangePercent: +t.priceChangePercent, quoteVolume: +t.quoteVolume || 0,
        highPrice: +t.highPrice, lowPrice: +t.lowPrice }))
        .filter(t => t.symbol && fin(t.lastPrice));
      /* Preserve freshness metadata: callers must not label a stale
         last-good ticker set as live (v4.4 sector freshness fix). */
      out.source = rows && rows.source; out.stale = !!(rows && rows.stale);
      out.ageMs = rows && rows.ageMs; out.fetchedAt = Date.now();
      return out;
    };
    if (force) { const v = await load(); cache.set("tickers|" + market, { t: Date.now(), v }); return v; }
    return cached("tickers|" + market, 30000, load);
  }
  async function ticker(symbol, market) {
    try {
      const t = NEW_API && A.ticker24.length > 1 ? await A.ticker24(symbol, market || "spot")
        : await A.ticker24(symbol);
      return { symbol, lastPrice: +t.lastPrice, priceChangePercent: +t.priceChangePercent,
        quoteVolume: +t.quoteVolume || 0,
        highPrice: +t.highPrice, lowPrice: +t.lowPrice,
        source: t.source, stale: !!t.stale, ageMs: t.ageMs || 0,
        demo: t.source === "demo", market: market || "spot" };
    } catch (e) { return null; }
  }
  async function universe(market) {
    market = market || "futures";
    return cached("universe|" + market, 300000, async () => {
      if (NEW_API) {
        try {
          const s = await A.symbols(market);
          const list = (s || []).map(x => typeof x === "string" ? x : x.symbol)
            .filter(x => x && x.endsWith("USDT"));
          list.source = s && s.source; list.demo = list.source === "demo";
          if (list.length) return list;
        } catch (e) { /* fall through */ }
      }
      const t = await tickers(market);
      const list = t.map(x => x.symbol).filter(x => x.endsWith("USDT"));
      list.source = t.source; list.demo = t.source === "demo";
      return list.length ? list : (CFG.symbols || ["BTCUSDT"]);
    });
  }
  async function mcaps() {
    if (typeof A.marketCaps !== "function") return null;
    return cached("mcaps", 600000, async () => {
      try {
        const m = await A.marketCaps();
        if (!m) return null;
        if (m instanceof Map) return m;
        const map = new Map();
        map.stale = !!m.stale; map.source = m.source;
        if (Array.isArray(m)) m.forEach(x => map.set(x.symbol, +(x.marketCap || x.mcap || x.cap)));
        else Object.keys(m).forEach(k => map.set(k, +(m[k] && typeof m[k] === "object" ? m[k].marketCap : m[k])));
        return map.size ? map : null;
      } catch (e) { return null; }
    });
  }
  const mcapOf = (map, symbol) => {
    if (!map) return null;
    const v = map.get(symbol) || map.get(symbol.replace(/USDT$/, "")) ||
      map.get(symbol.replace(/^1000/, ""));
    return fin(v) && v > 0 ? v : null;
  };
  async function futuresMeta() {
    return cached("futmeta", 30000, async () => {
      try { return (await A.futuresMeta()) || []; } catch (e) { return []; }
    });
  }
  /* OI with its label preserved (audit A10/B-H3): {value, source,
     demo}. Simulated OI is only ever shown labeled simulated. */
  async function openInterestInfo(symbol) {
    try {
      if (typeof A.openInterestInfo === "function") {
        const info = await A.openInterestInfo(symbol);
        return { value: fin(info.openInterest) ? +info.openInterest : null,
          source: info.source, demo: info.source === "demo" };
      }
      const v = await A.openInterest(symbol);
      return { value: fin(v) ? +v : null, source: null, demo: false };
    } catch (e) { return { value: null, source: null, demo: false }; }
  }
  async function openInterest(symbol) {
    const info = await openInterestInfo(symbol);
    return info.demo ? null : info.value;
  }
  /* Exact rolling change: price now vs price exactly `hours` ago.
     Prefers FFT_API.rollingChange; else reads it off a 1m/5m series. */
  async function rollingSeries(symbol, market, maxHours) {
    const tf = maxHours <= 25 ? "1m" : "5m";
    const bars = Math.ceil(maxHours * 60 / (TF_MS[tf] / 6e4)) + 3;
    const k = await K(symbol, tf, Math.min(bars, 1600), market);
    return { k, tf };
  }
  function rollingFromSeries(k, hours) {
    if (!k.length) return null;
    /* Fallback only (exact path is rollingChange): price at target =
       OPEN of the candle containing (lastTime - hours), matching the
       exact definition's then-price; tolerance one candle. */
    const now = k[k.length - 1].close, target = k[k.length - 1].time - hours * 36e5;
    let best = null;
    for (const c of k) { if (c.time <= target) best = c; else break; }
    if (!best || target - best.time > 11 * 6e4) return null;
    return (now / best.open - 1) * 100;
  }
  async function rolling(symbol, hours, market) {
    if (typeof A.rollingChange === "function") {
      try {
        /* rollingChange returns an OBJECT {changePct,...} — checking
           fin() on it always failed and silently used the candle-
           boundary approximation (audit B-M1). */
        const v = await A.rollingChange(symbol, hours, { market: market || "spot" });
        if (v && fin(v.changePct)) return +v.changePct;
        if (fin(v)) return +v;
      } catch (e) { /* compute locally */ }
    }
    const { k } = await rollingSeries(symbol, market || "spot", hours);
    return rollingFromSeries(k, hours);
  }
  /* batched scan with progress */
  async function scan(items, worker, opts) {
    opts = opts || {};
    const conc = opts.concurrency || 10;
    const out = new Array(items.length);
    let done = 0, next = 0;
    async function lane() {
      while (next < items.length) {
        const i = next++;
        try { out[i] = await worker(items[i], i); } catch (e) { out[i] = null; }
        done++;
        if (opts.onProgress) opts.onProgress(done, items.length);
      }
    }
    await Promise.all(Array.from({ length: Math.min(conc, items.length || 1) }, lane));
    return out;
  }
  const isDemo = () => { try { return !!A.isDemo(); } catch (e) { return false; } };
  /* One consistent price per screen: live ticker when it agrees with the
     charted candles, else the candle close (demo coherence). */
  const pickPrice = (tickerPrice, candleClose) =>
    (fin(tickerPrice) && fin(candleClose) && candleClose > 0 &&
     Math.abs(tickerPrice / candleClose - 1) < 0.005) ? tickerPrice : candleClose;

  /* ---------------- shared UI helpers ---------------- */
  let uidSeq = 0;
  const uid = p => p + "-" + (++uidSeq);
  const kpi = (label, value, sub) =>
    `<div class="kpi"><span>${label}</span><b>${value}</b>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
  /* Demo banner from the tool's OWN results where passed (audit
     B-H3): any result with source/demo = simulated shows the banner,
     regardless of what a concurrent hero/preview poll labeled last.
     With no arguments it falls back to the global flag. */
  const isDemoResult = r => !!r && (r === "demo" || r.source === "demo" ||
    r.demo === true || (Array.isArray(r) && r.some(isDemoResult)));
  const demoNote = (...results) => {
    const demo = results.length ? results.some(isDemoResult) : isDemo();
    const stale = results.some(r => r && r.stale);
    if (demo) return `<div class="banner show">Live exchange data is unreachable from this browser right now (network, CORS or regional block), so you are seeing clearly-labeled <b>simulated data</b> — one coherent simulated market, same price in every tool. The tool logic is identical.</div>`;
    if (stale) return `<div class="banner show">Showing <b>last-good (stale) data</b> — the live feed is unreachable right now and reconnecting. Values below are real but not current.</div>`;
    return "";
  };
  /* Null funding is unavailable, never 0.0000% (audit A6). */
  const fmtFunding = fund => fund && fin(fund.lastFundingRate)
    ? (+fund.lastFundingRate * 100).toFixed(4) + "%" +
      (fin(fund.fundingIntervalHours) && +fund.fundingIntervalHours !== 8
        ? " /" + fund.fundingIntervalHours + "h" : "")
    : "—";
  const fundingSub = fund => !fund || !fin(fund.lastFundingRate)
    ? "funding unavailable on this venue"
    : (fund.nextFundingTime ? "next " + tstr(+fund.nextFundingTime) : "") +
      (fin(fund.fundingIntervalHours) ? " · settles /" + fund.fundingIntervalHours + "h" : "");
  /* Refresh clears BOTH caches (audit B-M13): tools cache alone left
     API klines/tickers/meta serving identical data as "refreshed". */
  const clearAllCaches = () => {
    cache.clear();
    try { if (typeof A.clearCache === "function") A.clearCache({ keepHero: true }); } catch (e) {}
  };
  const table = (head, rows, clsName) =>
    `<div class="tablewrap"><table${clsName ? ` class="${clsName}"` : ""}><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
  const chartWrap = (title, id, clsName) =>
    `<div class="chart-wrap"><div class="chart-title"><h3>${title}</h3></div><canvas class="chart ${clsName || ""}" id="${id}"></canvas></div>`;
  const emptyState = (title, body) =>
    `<div class="panel" style="text-align:center;padding:34px 22px"><h3>${title}</h3><p class="muted" style="margin-top:8px">${body}</p></div>`;
  const note = text => `<p class="small muted" style="margin-top:10px">${text}</p>`;
  const drawLines = (cv, series, opts) => cv && CH.drawLines(cv, series, opts || {});
  const drawCandles = (cv, klines, overlays, opts) =>
    cv && CH.drawCandles(cv, klines, Object.assign({}, opts || {}, { overlays: overlays || [] }));

  function clearTimers(el) {
    (el.__fftTimers || []).forEach(t => { clearInterval(t); clearTimeout(t); });
    el.__fftTimers = [];
    if (el.__fftCleanup) { try { el.__fftCleanup(); } catch (e) {} el.__fftCleanup = null; }
  }
  function every(el, ms, fn) {
    let busy = false; /* overlap guard: a slow refresh never races itself */
    const t = setInterval(() => {
      if (!document.body.contains(el)) { clearInterval(t); return; }
      if (document.hidden || busy) return;
      busy = true;
      Promise.resolve().then(fn).catch(() => {}).finally(() => { busy = false; });
    }, ms);
    (el.__fftTimers = el.__fftTimers || []).push(t);
    return t;
  }
  /* Mount: toolbar + output region + stale-render token. On remount
     (shell Refresh / symbol change) the previous output is kept on
     screen under a progress bar instead of blanking to a spinner;
     first mount shows skeletons sized like the real content. */
  function mount(el, toolbarHtml) {
    clearTimers(el);
    const token = (el.__fftToken = (el.__fftToken || 0) + 1);
    const prevOut = el.querySelector(".tool-out");
    const keep = prevOut && !prevOut.querySelector(".skel-stack,.loading") &&
      prevOut.innerText.trim().length > 40 ? prevOut.innerHTML : null;
    el.innerHTML = `<div class="tool-bar">${toolbarHtml || ""}</div><div class="tool-out">${
      keep || `<div class="skel-stack" aria-label="Loading tool">
        <div class="skel" style="height:54px"></div>
        <div class="skel" style="height:320px"></div>
        <div class="skel" style="height:120px"></div></div>`}</div>`;
    const out = el.querySelector(".tool-out");
    if (keep) out.setAttribute("aria-busy", "true");
    return { out, bar: el.querySelector(".tool-bar"),
      alive: () => el.__fftToken === token && document.body.contains(el) };
  }
  /* Refresh state without blanking: if real content is on screen, keep
     it and show the progress bar (aria-busy); only a first load gets
     skeletons. Optional progress meter is preserved/added for scans. */
  function setLoading(out, msg, progId) {
    const hasContent = out && !out.querySelector(".skel-stack") &&
      out.innerText.trim().length > 40;
    if (hasContent) {
      out.setAttribute("aria-busy", "true");
      if (progId && !out.querySelector("#" + progId))
        out.insertAdjacentHTML("afterbegin", progressHtml(progId));
      return;
    }
    out.innerHTML = `<div class="skel-stack" aria-label="${esc(msg || "Loading")}">
        <div class="skel" style="height:54px"></div>
        <div class="skel" style="height:320px"></div>
        <div class="skel" style="height:120px"></div></div>` +
      (progId ? progressHtml(progId) : "");
  }
  function clearLoading(out) { if (out) out.removeAttribute("aria-busy"); }
  /* When fresh content replaces the kept output, drop the busy bar. */
  if (typeof MutationObserver !== "undefined") {
    const mo = new MutationObserver(muts => {
      muts.forEach(mu => {
        const out = mu.target;
        if (mu.removedNodes.length && out.classList &&
            out.classList.contains("tool-out") &&
            out.getAttribute("aria-busy") === "true" &&
            !out.querySelector(".skel-stack"))
          out.removeAttribute("aria-busy");
      });
    });
    const startObs = () => { if (document.body) mo.observe(document.body,
      { childList: true, subtree: true }); };
    if (document.body) startObs();
    else document.addEventListener("DOMContentLoaded", startObs);
  }
  const ctlLabel = t => `<label class="small muted" style="text-transform:uppercase;letter-spacing:.08em;font-weight:700">${t}</label>`;
  function selectHtml(id, options, value) {
    return `<select id="${id}">${options.map(o => {
      const v = Array.isArray(o) ? o[0] : o, label = Array.isArray(o) ? o[1] : o;
      return `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(label)}</option>`;
    }).join("")}</select>`;
  }
  function segHtml(id, options, value) {
    return `<span id="${id}" style="display:inline-flex;gap:4px;flex-wrap:wrap">${options.map(o => {
      const v = Array.isArray(o) ? o[0] : o, label = Array.isArray(o) ? o[1] : o;
      const on = String(v) === String(value);
      return `<button type="button" class="btn small ${on ? "" : "ghost"}" data-seg="${esc(v)}" style="padding:5px 11px">${esc(label)}</button>`;
    }).join("")}</span>`;
  }
  function wireSeg(root, id, fn) {
    const wrap = root.querySelector("#" + id);
    if (!wrap) return;
    wrap.querySelectorAll("[data-seg]").forEach(b => b.onclick = () => {
      wrap.querySelectorAll("[data-seg]").forEach(x => x.classList.add("ghost"));
      b.classList.remove("ghost");
      fn(b.dataset.seg);
    });
  }
  function symbolPickerHtml(id, symbol) {
    return `${ctlLabel("Symbol")}<input type="text" id="${id}" list="${id}-list" value="${esc(symbol)}"
      style="width:130px;text-transform:uppercase" autocomplete="off" spellcheck="false">
      <datalist id="${id}-list"></datalist>`;
  }
  async function wireSymbolPicker(root, id, market, fn) {
    const input = root.querySelector("#" + id);
    if (!input) return;
    universe(market).then(list => {
      const dl = root.querySelector("#" + id + "-list");
      if (dl) dl.innerHTML = list.slice(0, 1200).map(s => `<option value="${esc(s)}">`).join("");
    }).catch(() => {});
    const commit = () => {
      let v = input.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (!v) return;
      if (!v.endsWith("USDT")) v += "USDT";
      input.value = v;
      fn(v);
    };
    input.addEventListener("change", commit);
    input.addEventListener("keydown", e => { if (e.key === "Enter") commit(); });
  }
  function progressHtml(id) {
    return `<div id="${id}" style="display:none;margin:10px 0"><div class="meter" style="min-width:0"><i style="width:0%"></i></div>
      <p class="small muted" style="margin-top:5px"></p></div>`;
  }
  function setProgress(root, id, done, total, label) {
    const box = root.querySelector("#" + id);
    if (!box) return;
    box.style.display = done >= total ? "none" : "block";
    const bar = box.querySelector("i"), txt = box.querySelector("p");
    if (bar) bar.style.width = (total ? done / total * 100 : 0) + "%";
    if (txt) txt.textContent = (label || "Scanning") + " " + done + " / " + total + "…";
  }
  /* Sortable table: header click toggles; state {key, dir}. */
  function sortableHead(cols, state) {
    return cols.map(c => {
      const arrow = state.key === c.key ? (state.dir > 0 ? " ↑" : " ↓") : "";
      return `<th data-sort="${esc(c.key)}" style="cursor:pointer" title="Sort">${c.label}${arrow}</th>`;
    }).join("");
  }
  function wireSort(root, state, rerender) {
    root.querySelectorAll("[data-sort]").forEach(th => th.onclick = () => {
      const k = th.dataset.sort;
      if (state.key === k) state.dir *= -1; else { state.key = k; state.dir = -1; }
      rerender();
    });
  }
  const sortRows = (rows, state) => rows.slice().sort((a, b) => {
    const va = a[state.key], vb = b[state.key];
    if (va === null || va === undefined) return 1;
    if (vb === null || vb === undefined) return -1;
    return (typeof va === "string" ? va.localeCompare(vb) : va - vb) * state.dir;
  });
  function notify(title, body) {
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "granted")
        new Notification(title, { body });
    } catch (e) { /* in-page list still shows it */ }
  }
  async function askNotify() {
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "default")
        await Notification.requestPermission();
    } catch (e) {}
  }

  /* ---------------- calendar anchors / sessions ---------------- */
  function anchorStart(period, now) {
    const d = new Date(now || Date.now());
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    switch (period) {
      case "D": return Date.UTC(y, m, d.getUTCDate());
      case "W": { const day = (d.getUTCDay() + 6) % 7; return Date.UTC(y, m, d.getUTCDate() - day); }
      case "M": return Date.UTC(y, m, 1);
      case "Q": return Date.UTC(y, Math.floor(m / 3) * 3, 1);
      case "6M": return Date.UTC(y, m < 6 ? 0 : 6, 1);
      case "Y": return Date.UTC(y, 0, 1);
      default: return Date.UTC(y, m, d.getUTCDate());
    }
  }
  function prevAnchorStart(period, now) {
    const start = anchorStart(period, now);
    return anchorStart(period, start - 1);
  }
  const ANCHOR_TF = { D: "5m", W: "15m", M: "1h", Q: "4h", "6M": "1d", Y: "1d" };
  async function anchoredVwapSet(symbol, market, periods) {
    const now = Date.now();
    const out = {};
    await Promise.all((periods || ["D", "W", "M", "Q", "6M", "Y"]).map(async p => {
      const tf = ANCHOR_TF[p], start = anchorStart(p, now), prevStart = prevAnchorStart(p, now);
      const bars = Math.min(1600, Math.ceil((now - prevStart) / TF_MS[tf]) + 4);
      const k = await K(symbol, tf, bars, market);
      const cur = k.filter(c => c.time >= start);
      const prev = k.filter(c => c.time >= prevStart && c.time < start);
      out[p] = { start, prevStart, tf, value: vwapValue(cur), prevValue: vwapValue(prev),
        bars: cur.length, prevBars: prev.length, source: k.source };
      if (k.source === "demo") out.source = "demo";
      else if (!out.source) out.source = k.source;
    }));
    return out;
  }
  /* Session volume profiles + naked POCs for D/W/M. */
  async function sessionProfiles(symbol, market, period, sessionsBack) {
    const tf = period === "D" ? "15m" : period === "W" ? "1h" : "4h";
    const spanMs = period === "D" ? 864e5 : period === "W" ? 6048e5 : 2592e6;
    const bars = Math.min(2200, Math.ceil(spanMs * (sessionsBack + 1) / TF_MS[tf]) + 8);
    const k = await K(symbol, tf, bars, market);
    const sessions = [];
    let cursor = anchorStart(period === "M" ? "M" : period, Date.now());
    for (let s = 0; s <= sessionsBack; s++) {
      const start = period === "M" ? anchorStart("M", cursor) : cursor;
      const end = s === 0 ? Date.now() + 1 : sessions[s - 1].start;
      const slice = k.filter(c => c.time >= start && c.time < end);
      if (slice.length >= 4) {
        const vp = ind.volumeProfile(slice, 40);
        const later = k.filter(c => c.time >= end);
        const touched = later.some(c => c.low <= vp.poc && vp.poc <= c.high);
        sessions.push({ start, end, vp, bars: slice.length, naked: s > 0 && !touched,
          high: Math.max.apply(null, slice.map(c => c.high)),
          low: Math.min.apply(null, slice.map(c => c.low)) });
      }
      cursor = prevAnchorStart(period === "M" ? "M" : period, start);
      if (cursor >= start) break;
    }
    return { tf, sessions, klines: k, source: k.source, demo: k.source === "demo" };
  }

  /* ---------------- confluence / zones / signals ---------------- */
  const CONF_TFS = [["15m", "D"], ["1h", "W"], ["4h", "M"], ["1d", "Q"], ["1w", "Y"]];
  async function confluence(symbol, market) {
    market = market || "spot";
    const [vwaps, tick] = await Promise.all([
      anchoredVwapSet(symbol, market, ["D", "W", "M", "Q", "Y"]),
      ticker(symbol, market)
    ]);
    const rows = [];
    let score = 0, available = 0, demo = isDemoResult(vwaps) || isDemoResult(tick);
    /* v4.4 accuracy fix: price-vs-EMA/VWAP votes use the LIVE price.
       Using each timeframe's last closed close meant the 1W row could
       vote bullish (old weekly close above yearly VWAP) while the
       live price on screen sat below that VWAP. EMA/OBV/RSI remain
       closed-candle reads. */
    let livePrice = tick && fin(+tick.lastPrice) && +tick.lastPrice > 0
      ? +tick.lastPrice : null;
    for (const [tf, anchor] of CONF_TFS) {
      const k = await K(symbol, tf, 520, market);
      if (k.source === "demo") demo = true;
      const closed = k.slice(0, -1); /* closed-candle reads: no repaint */
      const c = closes(closed), closedPrice = c.length ? c[c.length - 1] : null;
      if (livePrice === null && k.length) livePrice = k[k.length - 1].close;
      const ema200 = lastVal(ind.ema(c, 200));
      const obvArr = ind.obv(closed), obvEma = lastVal(ind.ema(obvArr, 21));
      const rsi = lastVal(ind.rsi(c, 14));
      const vwap = vwaps[anchor] ? vwaps[anchor].value : null;
      const checks = ind.confluenceChecks
        ? ind.confluenceChecks({ price: livePrice, ema200,
            obv: obvArr[obvArr.length - 1], obvEma, rsi, vwap })
        : [ema200 !== null && livePrice > ema200,
           obvEma !== null && obvArr[obvArr.length - 1] > obvEma,
           rsi !== null && rsi >= 50,
           vwap !== null && livePrice > vwap];
      /* Tri-state: a check whose inputs are missing is unavailable
         (null), never a bearish vote. Score is out of `available`. */
      const avail = [fin(livePrice) && fin(ema200),
        fin(obvArr[obvArr.length - 1]) && fin(obvEma),
        fin(rsi), fin(livePrice) && fin(vwap)];
      const tri = checks.map((chk, i) => avail[i] ? !!chk : null);
      const sub = tri.filter(Boolean).length;
      const subAvail = avail.filter(Boolean).length;
      score += sub; available += subAvail;
      rows.push({ tf, anchor, price: livePrice, closedPrice, ema200, rsi, vwap,
        checks: tri, sub, subAvail,
        livePrice: k.length ? k[k.length - 1].close : null });
    }
    const price = pickPrice(tick && tick.lastPrice, livePrice);
    return { rows, score, available, price, vwaps, demo,
      source: demo ? "demo" : (tick && tick.source) };
  }
  const verdictOf = (score, available) => {
    const total = available || 20;
    if (!total) return "No data";
    const r = score / total; /* same fractions as 15/12/5/8 of 20 */
    return r >= 0.75 ? "Strong bullish agreement"
      : r >= 0.60 ? "Bullish lean" : r <= 0.25 ? "Strong bearish agreement"
      : r <= 0.40 ? "Bearish lean" : "Mixed / ranging";
  };

  async function buildZones(symbol, market, tf) {
    market = market || "spot"; tf = tf || "4h";
    const [k, k4, vwaps, tick] = await Promise.all([
      K(symbol, tf, 520, market), K(symbol, "4h", 520, market),
      anchoredVwapSet(symbol, market, ["D", "W", "M"]), ticker(symbol, market)
    ]);
    const c = closes(k), price = pickPrice(tick && tick.lastPrice, c.length ? c[c.length - 1] : null);
    if (!fin(price) || price <= 0)
      return { price: null, atr: null, klines: k, zones: [], swing: null,
        source: k.source, demo: k.source === "demo" };
    const atr = lastVal(ind.atr(k, 14)) || price * 0.01;
    const cands = [];
    const add = (p, src, family, weight) => { if (fin(p) && p > 0) cands.push({ price: p, src, family, weight }); };
    /* volume profile on lower-TF data (session + naked POCs) */
    const [sessD, sessW] = await Promise.all([
      sessionProfiles(symbol, market, "D", 10), sessionProfiles(symbol, market, "W", 6)
    ]);
    const curD = sessD.sessions[0], curW = sessW.sessions[0];
    if (curD) { add(curD.vp.poc, "Daily POC", "VP", 3); add(curD.vp.vah, "Daily VAH", "VP", 2); add(curD.vp.val, "Daily VAL", "VP", 2); }
    if (curW) { add(curW.vp.poc, "Weekly POC", "VP", 3); add(curW.vp.vah, "Weekly VAH", "VP", 2); add(curW.vp.val, "Weekly VAL", "VP", 2); }
    sessD.sessions.filter(s => s.naked).slice(0, 4).forEach(s => add(s.vp.poc, "Naked POC " + dstr(s.start), "VP", 2.5));
    ["D", "W", "M"].forEach(p => {
      if (vwaps[p]) { add(vwaps[p].value, p + " VWAP", "VWAP", 2); add(vwaps[p].prevValue, "Prev " + p + " VWAP", "VWAP", 1.5); }
    });
    const swing = lastSwing(k, 2.5);
    fibLevelsL(swing).filter(l => [0.382, 0.5, 0.618, 0.65, 0.786].includes(l.ratio))
      .forEach(l => add(l.price, "Fib " + (l.ratio * 100).toFixed(1) + "%", "Fib", l.ratio === 0.618 || l.ratio === 0.65 ? 2.5 : 1.5));
    const swing4 = lastSwing(k4, 2.5);
    fibLevelsL(swing4).filter(l => [0.618, 0.65].includes(l.ratio))
      .forEach(l => add(l.price, "4H golden pocket " + (l.ratio * 100).toFixed(1) + "%", "Fib", 2));
    add(lastVal(ind.ema(c, 50)), "EMA 50 (" + tf + ")", "EMA", 1.5);
    add(lastVal(ind.ema(c, 200)), "EMA 200 (" + tf + ")", "EMA", 2);
    const kd = await K(symbol, "1d", 320, market);
    add(lastVal(ind.ema(closes(kd), 50)), "EMA 50 (1d)", "EMA", 1.5);
    add(lastVal(ind.ema(closes(kd), 200)), "EMA 200 (1d)", "EMA", 2);
    ind.swingPivots(k4, 2).slice(-8).forEach(p =>
      add(p.price, (p.type === "high" ? "Swing high " : "Swing low ") + dstr(p.time), "Structure", 2));
    const mag = Math.pow(10, Math.floor(Math.log10(price)) - 1);
    for (let m = -2; m <= 2; m++) add(Math.round(price / mag) * mag + m * mag, "Round " + fmt(Math.round(price / mag) * mag + m * mag), "Round", 1);
    /* cluster within max(0.15% of price, 0.3 ATR) of the running centre */
    const tol = Math.max(price * 0.0015, atr * 0.3);
    const merged = [];
    cands.sort((a, b) => a.price - b.price).forEach(cand => {
      const hit = merged.find(m => Math.abs(m.center - cand.price) <= tol);
      if (hit) {
        hit.members.push(cand);
        const wsum = hit.members.reduce((a, x) => a + x.weight, 0);
        hit.center = hit.members.reduce((a, x) => a + x.price * x.weight, 0) / wsum;
      } else merged.push({ center: cand.price, members: [cand] });
    });
    const zones = merged.map(m => {
      const families = Array.from(new Set(m.members.map(x => x.family)));
      const weight = m.members.reduce((a, x) => a + x.weight, 0);
      const lo = Math.min.apply(null, m.members.map(x => x.price));
      const hi = Math.max.apply(null, m.members.map(x => x.price));
      const band = Math.max(hi - lo, price * 0.0012);
      const grade = (families.length >= 4 || weight >= 7) ? "A" : (families.length >= 2 || weight >= 3.5) ? "B" : "C";
      /* touches: 4H candles that wicked into the band and closed away */
      let touches = 0;
      k4.slice(-120).forEach(candle => {
        const inBand = candle.low <= m.center + band / 2 && candle.high >= m.center - band / 2;
        const closedAway = Math.abs(candle.close - m.center) > band / 2;
        if (inBand && closedAway) touches++;
      });
      return { price: m.center, from: m.center - band / 2, to: m.center + band / 2,
        srcs: m.members.map(x => x.src), families, weight, grade, touches,
        type: m.center >= price ? "Resistance" : "Support",
        dist: (m.center / price - 1) * 100 };
    }).sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist));
    const demo = [k, k4, kd, tick, vwaps, sessD, sessW].some(isDemoResult);
    return { price, atr, klines: k, zones, swing, demo,
      source: demo ? "demo" : k.source };
  }

  function divergence(klines, series) {
    /* last two swing highs/lows: price HH + indicator LH = bearish, etc. */
    const piv = swingPivotsL(klines.slice(-90), 1.6);
    const off = klines.length - Math.min(90, klines.length);
    const highs = piv.filter(p => p.type === "high" && fin(series[p.i + off]));
    const lows = piv.filter(p => p.type === "low" && fin(series[p.i + off]));
    let bear = false, bull = false;
    if (highs.length >= 2) {
      const a = highs[highs.length - 2], b = highs[highs.length - 1];
      bear = b.price > a.price && series[b.i + off] < series[a.i + off];
    }
    if (lows.length >= 2) {
      const a = lows[lows.length - 2], b = lows[lows.length - 1];
      bull = b.price < a.price && series[b.i + off] > series[a.i + off];
    }
    return { bear, bull };
  }

  /* ---------------- guide / metadata helpers ---------------- */
  const GUIDE = (intro, bullets, faqs) => ({ intro, bullets, faqs });
  const stdFaq = name => [
    [`Does the ${name} place trades?`, "No. Every FFT tool only reads public market data. Nothing connects to your exchange account and no orders are ever placed."],
    ["Is this financial advice?", "No. It is educational analytics and decision support. Crypto and leveraged trading carry a high risk of loss; decisions stay with you."],
  ];

  /* ================================================================
     1. ORDER FLOW
     ================================================================ */
  /* Aggregated depth is a SPOT book on every venue (audit B-H1) —
     labeled spot everywhere it feeds futures tools. The single-venue
     fallback is explicitly spot too, with its source preserved. */
  async function aggregatedBook(symbol) {
    const x = X();
    if (x && x.aggregatedDepth) {
      try {
        const agg = await x.aggregatedDepth(symbol);
        if (agg && ((agg.bids && agg.bids.length) || (agg.asks && agg.asks.length))) return agg;
        if (agg && agg.venues) {
          const d = await A.depth(symbol, 50, "spot");
          return { venues: agg.venues, bids: d.bids, asks: d.asks, fallback: true,
            market: "spot", source: d.source, demo: d.source === "demo",
            crossed: d.crossed, locked: d.locked,
            imbalanceScope: "single-venue spot fallback book, displayed levels only" };
        }
      } catch (e) { /* fall through */ }
    }
    const d = await A.depth(symbol, 50, "spot");
    return { venues: [{ venue: "Single venue", ok: true }], bids: d.bids, asks: d.asks,
      fallback: true, market: "spot", source: d.source, demo: d.source === "demo",
      crossed: d.crossed, locked: d.locked,
      imbalanceScope: "single-venue spot fallback book, displayed levels only" };
  }
  const orderFlowTool = {
    id: "order-flow", name: "Order Flow",
    tags: ["Session VP", "Bar Stats", "CVD", "Liquidations"],
    desc: "Live candles with CVD and anchored VWAPs, Bar Stats, daily/weekly/monthly session volume profiles with naked POCs, $20M+ whale bubbles, liquidations and the 7-exchange aggregated spot depth ladder.",
    related: ["footprint", "volume-profile", "confluence-zones", "signals"],
    stats: [["7", "Exchanges in the ladder"], ["$20M+", "Whale bubble filter"], ["D / W / M", "Session profiles"], ["0", "Installs or API keys"]],
    guide: GUIDE("Price tells you what happened; order flow hints at who pushed it. Candles carry daily/weekly/monthly anchored VWAPs, CVD tracks aggressive buying versus selling from exact taker-buy candle data, Bar Stats flags standout bars against the prior 60, session profiles mark where each period did its business, and the ladder aggregates resting size across up to seven venues.",
      ["Large resting walls can slow price — until they are pulled or eaten. Wall tags mark levels at least 3× the median size in range.",
       "CVD rising with price confirms buyers; price making a new high while CVD does not is a divergence warning.",
       "A naked POC (a prior session's busiest price, not revisited since) often acts like a magnet.",
       "Bar Stats cells highlighted at 2.5σ+ versus the prior 60 bars are where something unusual happened.",
       "Venues that are region-blocked or offline are listed as unavailable instead of being silently faked.",
       "The aggregated depth ladder is a spot book merged across venues (labeled spot), even in Futures mode — perpetual resting size is not merged into it."],
      [["Where does the data come from?", "Public order-book, trade, candle and liquidation endpoints (Binance, Bybit, OKX, Bitget, Gate, HTX, Coinbase), queried from your browser. No account or API key is involved."],
       ["Is delta exact?", "On Binance candles, yes: delta = 2 × taker-buy volume − total volume, straight from the exchange. Aggregated spot+futures sums both Binance books."],
       ["What is a whale bubble?", "Aggressive trades summed per price level per candle; clusters at or above your threshold ($20M / $50M / $100M) are drawn as bubbles — green buying, purple selling."],
       ...stdFaq("Order Flow")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", tf: ctx.tf || "1h", market: ctx.market || "futures",
        vpTab: "D", whaleMin: 20e6, ladderRange: 1, cvdAnchor: "session",
        alerts: { whale: false, liq: false, wall: false, div: false }, alertLog: [] };
      const symId = uid("of-sym"), tfId = uid("of-tf");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Timeframe")}${selectHtml(tfId, TFS, S.tf)}
        ${ctlLabel("Market")}${segHtml("of-market", [["futures", "Futures"], ["spot", "Spot"], ["agg", "Spot + Futures"]], S.market)}
        ${ctlLabel("Whale bubbles")}${segHtml("of-whale", [[20e6, "$20M+"], [50e6, "$50M+"], [100e6, "$100M+"]], S.whaleMin)}
        <button class="btn small ghost" id="of-refresh">Refresh</button>`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      bar.querySelector("#" + tfId).onchange = e => { S.tf = e.target.value; update(); };
      wireSeg(bar, "of-market", v => { S.market = v; update(); });
      wireSeg(bar, "of-whale", v => { S.whaleMin = +v; update(); });
      bar.querySelector("#of-refresh").onclick = () => { clearAllCaches(); update(); };

      async function update() {
        setLoading(out, `Loading aggregated order flow…`);
        const mkt = S.market === "agg" ? "futures" : S.market;
        const [k, kSpot, agg, tick, vwaps] = await Promise.all([
          K(S.symbol, S.tf, 220, mkt),
          S.market === "agg" ? K(S.symbol, S.tf, 220, "spot") : Promise.resolve(null),
          aggregatedBook(S.symbol), ticker(S.symbol, mkt),
          anchoredVwapSet(S.symbol, mkt, ["D", "W", "M"])
        ]);
        if (!alive()) return;
        const price = pickPrice(tick && tick.lastPrice, k.length ? k[k.length - 1].close : null);
        /* CVD from candle delta, anchored */
        const anchorTime = S.cvdAnchor === "week" ? anchorStart("W")
          : S.cvdAnchor === "24h" ? Date.now() - 864e5 : anchorStart("D");
        /* Unknown taker delta (Bybit/OKX candles) => CVD unknown from
           that bar on, never a flat 0 or resumed accumulation (A10). */
        const cvdOf = series => {
          let acc = 0, unknown = false;
          return series.map(c => {
            if (c.time < anchorTime) return null;
            if (!fin(c.takerBuy)) unknown = true;
            if (unknown) return null;
            acc += (2 * c.takerBuy - c.volume) * c.close;
            return acc;
          });
        };
        let cvd = cvdOf(k);
        if (kSpot) {
          const byTime = new Map(kSpot.map(c => [c.time, c]));
          let acc = 0, unknown = false;
          cvd = k.map(c => {
            const s = byTime.get(c.time);
            if (c.time < anchorTime) return null;
            if (!fin(c.takerBuy) || !s || !fin(s.takerBuy)) unknown = true;
            if (unknown) return null;
            acc += (2 * c.takerBuy - c.volume) * c.close;
            acc += (2 * s.takerBuy - s.volume) * s.close;
            return acc;
          });
        }
        const cvdNow = lastVal(cvd);
        /* divergence: price HH vs CVD LH over visible window */
        const vis = k.slice(-90), cvdVis = cvd.slice(-90);
        const div = divergence(vis, cvdVis);
        /* whale clusters: aggTrades summed per price bucket × candle */
        let trades = [];
        try { trades = await A.aggTrades(S.symbol, 1000, NEW_API ? { market: mkt } : undefined); } catch (e) { trades = []; }
        if (!alive()) return;
        const tfMs = TF_MS[S.tf] || 36e5;
        const step = CH.niceRowStep(price * 0.01, 20);
        const clusters = new Map();
        (trades || []).forEach(t => {
          const usdV = t.qty * t.price;
          const key = Math.floor(t.time / tfMs) + "|" + Math.round(t.price / step) + "|" + (t.isBuyerMaker ? "s" : "b");
          const cur = clusters.get(key) || { time: t.time, price: t.price, usd: 0, side: t.isBuyerMaker ? "sell" : "buy", n: 0 };
          cur.usd += usdV; cur.n++; cur.price = (cur.price * (cur.n - 1) + t.price) / cur.n;
          clusters.set(key, cur);
        });
        const clusterList = Array.from(clusters.values()).sort((a, b) => b.usd - a.usd);
        const bubbleSrc = (X() && X().whaleBubbles)
          ? X().whaleBubbles(trades, tfMs, S.whaleMin).map(g => ({ time: g.time, price: g.price, usd: g.usd, side: g.side }))
          : clusterList.filter(c => c.usd >= S.whaleMin);
        const bubbles = bubbleSrc.slice(0, 24).map(c => {
          const i = vis.findIndex(candle => c.time >= candle.time && c.time < candle.time + tfMs);
          return i >= 0 ? { i, price: c.price, usd: c.usd, side: c.side } : null;
        }).filter(Boolean);
        /* bar stats with σ vs prior 60 */
        const stats = ind.barStats(k);
        const zOf = (arr, i) => {
          const prior = arr.slice(Math.max(0, i - 60), i).filter(fin);
          if (prior.length < 12 || !fin(arr[i])) return null;
          const mean = prior.reduce((a, v) => a + v, 0) / prior.length;
          const sd = Math.sqrt(prior.reduce((a, v) => a + (v - mean) ** 2, 0) / prior.length) || 1;
          return (arr[i] - mean) / sd;
        };
        const volArr = stats.map(s => s.volume), dArr = stats.map(s => s.delta);
        /* ladder binned by % range */
        const mid = agg.bids.length && agg.asks.length ? (agg.bids[0][0] + agg.asks[0][0]) / 2 : price;
        const binBook = levels => {
          const bins = new Map();
          levels.forEach(([p, q]) => {
            const pctAway = Math.abs(p / mid - 1) * 100;
            if (pctAway > S.ladderRange) return;
            const key = Math.round(p / (mid * S.ladderRange / 100 / 14));
            const cur = bins.get(key) || { price: p, qty: 0 };
            cur.qty += q; cur.price = p;
            bins.set(key, cur);
          });
          return Array.from(bins.values()).sort((a, b) => b.price - a.price);
        };
        const askBins = binBook(agg.asks).slice(-14), bidBins = binBook(agg.bids).slice(0, 14);
        const allQty = askBins.concat(bidBins).map(b => b.qty);
        const medQty = medianL(allQty) || 0;
        let cumAsk = 0; const askRows = askBins.map(b => ({ ...b, cum: cumAsk += b.qty }));
        let cumBid = 0; const bidRows = bidBins.map(b => ({ ...b, cum: cumBid += b.qty }));
        const maxCum = Math.max(cumAsk, cumBid, 0.0001);
        const liveVenues = (agg.venues || []).filter(v => v.ok && !v.excluded);
        const venueStrip = (agg.venues || []).map(v =>
          `<span class="tag" style="${v.ok && !v.excluded ? "" : "opacity:.45"}">${esc(v.venue)}${v.crossed ? " (crossed, excluded)" : v.excluded ? " (excluded)" : v.ok && v.stale ? " (stale)" : v.ok ? " ●" : " ○"}</span>`).join(" ");
        const ladderRow = (r, side) => {
          const wall = medQty > 0 && r.qty >= medQty * 3;
          return `<tr class="ladder"><td class="${side === "bid" ? "pos" : "neg"}">${fmt(r.price)}</td>
            <td>${fmt(r.qty, 3)}${wall ? ` <span class="tag" style="color:${AMBER}">WALL</span>` : ""}</td>
            <td>${fmt(r.cum, 3)}</td>
            <td style="width:34%"><div class="depthbar" style="width:${Math.max(3, r.cum / maxCum * 100)}%;background:${side === "bid" ? GREEN : RED}"></div></td></tr>`;
        };
        /* whale prints table */
        let prints = [];
        const x = X();
        if (x && x.whaleTrades) { try { prints = await x.whaleTrades(S.symbol, 100000); } catch (e) { prints = []; } }
        if (!alive()) return;
        if (!prints.length && trades.length) {
          prints = trades.map(t => ({ time: t.time, price: t.price, qty: t.qty,
            usd: t.qty * t.price, isBuyerMaker: t.isBuyerMaker,
            venue: trades.source || "tape", market: mkt }))
            .sort((a, b) => b.usd - a.usd).slice(0, 10);
        }
        const printsAreWhales = prints.length && prints[0].usd >= 100000;
        /* session VP */
        const sess = await sessionProfiles(S.symbol, mkt, S.vpTab, S.vpTab === "D" ? 20 : S.vpTab === "W" ? 10 : 6);
        if (!alive()) return;
        const curSess = sess.sessions[0];
        const naked = sess.sessions.filter(s => s.naked).slice(0, 6);
        /* estimated liquidation levels (model, labeled) */
        const oiInfo = await openInterestInfo(S.symbol);
        const oi = oiInfo.value;
        if (!alive()) return;
        const liqLevels = [10, 25, 50, 75, 100].map(lev => ({
          lev, long: price * (1 - 0.92 / lev), short: price * (1 + 0.92 / lev) }));

        out.innerHTML = demoNote(k, tick, agg, oiInfo) + `
        <div class="kpis">
          ${kpi("Price", fmt(price), pct(tick && tick.priceChangePercent) + " 24H · " + esc(S.market === "agg" ? "spot+futures" : S.market) +
            (tick && tick.stale ? " · stale ticker" : ""))}
          ${kpi("Best bid / ask (agg spot)", agg.bids.length && agg.asks.length ? fmt(agg.bestBid ?? agg.bids[0][0]) + " / " + fmt(agg.bestAsk ?? agg.asks[0][0]) : "—",
            (agg.fallback ? "single-venue spot fallback book" : liveVenues.length + " spot venues merged") +
            (agg.crossed ? " · crossed tops" : agg.locked ? " · locked" : agg.oneSided ? " · one-sided" : ""))}
          ${kpi("CVD (" + (S.cvdAnchor === "week" ? "weekly" : S.cvdAnchor === "24h" ? "24H" : "session") + ")", usd(cvdNow),
            cvdNow === null ? "no taker data" : cvdNow >= 0 ? "net aggressive buying" : "net aggressive selling")}
          ${kpi("CVD divergence", div.bear ? "Bearish" : div.bull ? "Bullish" : "None",
            div.bear ? "price HH, CVD LH" : div.bull ? "price LL, CVD HL" : "price and CVD agree")}
          ${kpi("Open interest (perp)", oi === null ? "—" : fmt(oi, 0) + " base units",
            oi === null ? "unavailable" : usd(oi * price) + (oiInfo.demo ? " · simulated" : ""))}
        </div>
        <p style="margin-bottom:12px">${venueStrip}${agg.fallback ? ` <span class="small muted">— aggregated spot venues unreachable, showing the single-venue spot fallback book</span>` : ` <span class="small muted">— spot books merged; imbalance/balance covers ${esc(agg.imbalanceScope || "displayed bins only")}</span>`}</p>
        <div class="cols">
          <div>
            ${chartWrap("Price (" + esc(S.tf) + ") · anchored VWAPs · whale bubbles ≥ " + usd(S.whaleMin), "of-price", "tall")}
            <div style="display:flex;gap:8px;align-items:center;margin:12px 0 6px;flex-wrap:wrap">
              <h3 style="margin:0">Cumulative volume delta</h3>${segHtml("of-cvd-anchor", [["session", "Session 00:00 UTC"], ["week", "Weekly"], ["24h", "24H"]], S.cvdAnchor)}
            </div>
            ${chartWrap("", "of-cvd", "small")}
            <h3 style="margin:18px 0 8px">Bar Stats — standout bars vs prior 60 (σ)</h3>
            ${table(["Time", "Volume", "Buy vol", "Sell vol", "Delta", "% delta", "Vol σ", "Delta σ"],
              k.slice(-12).map((c, j) => {
                const i = k.length - 12 + j, s = stats[i];
                const zv = zOf(volArr, i), zd = zOf(dArr.map(v => v === null ? null : Math.abs(v)), i);
                const hot = z => z !== null && Math.abs(z) >= 2.5;
                const cell = (v, z) => `<td style="${hot(z) ? "background:rgba(245,181,68,.18);font-weight:700" : ""}">${v}</td>`;
                return `<tr class="ladder"><td>${dtstr(c.time)}</td>${cell(fmt(s.volume, 1), zv)}
                  <td class="pos">${fmt(s.buyVol, 1)}</td><td style="color:${PURPLE}">${fmt(s.sellVol, 1)}</td>
                  <td style="color:${s.delta >= 0 ? GREEN : PURPLE}">${fmt(s.delta, 1)}</td>
                  <td style="color:${s.delta >= 0 ? GREEN : PURPLE}">${s.pctDelta === null ? "—" : pct(s.pctDelta, 1)}</td>
                  ${cell(zv === null ? "—" : zv.toFixed(1) + "σ", zv)}${cell(zd === null ? "—" : zd.toFixed(1) + "σ", zd)}</tr>`;
              }).reverse())}
            ${note("Delta = 2 × taker-buy − volume (exact Binance candle data). Amber cells are ≥2.5σ versus the prior 60 bars.")}
          </div>
          <div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
              <h3 style="margin:0">Session volume profile</h3>
              ${segHtml("of-vp-tab", [["D", "Daily"], ["W", "Weekly"], ["M", "Monthly"]], S.vpTab)}
            </div>
            ${curSess ? chartWrap((S.vpTab === "D" ? "Today" : S.vpTab === "W" ? "This week" : "This month") +
              " · POC " + fmt(curSess.vp.poc) + " · VAH " + fmt(curSess.vp.vah) + " · VAL " + fmt(curSess.vp.val), "of-vp", "small")
              : emptyState("No session data", "Session candles are unavailable right now.")}
            ${naked.length ? `<p class="small" style="margin-top:8px"><b>Naked POCs:</b> ${naked.map(s =>
              `<span class="tag" style="color:${PURPLE}">${fmt(s.vp.poc)} · ${dstr(s.start)}</span>`).join(" ")}</p>`
              : note("No naked POCs in the sessions checked — every prior POC has been revisited.")}
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:18px 0 8px">
              <h3 style="margin:0">Aggregated spot depth ladder</h3>
              ${segHtml("of-ladder", [[0.25, "±0.25%"], [0.5, "±0.5%"], [1, "±1%"], [2.5, "±2.5%"], [5, "±5%"], [10, "±10%"]], S.ladderRange)}
            </div>
            ${table(["Price", "Size", "Cumulative", "Depth"],
              askRows.slice().reverse().map(r => ladderRow(r, "ask"))
                .concat([`<tr><td colspan="4" style="text-align:center;color:${AMBER}"><b>${fmt(price)}</b> · binned ladder spread ${agg.bids.length && agg.asks.length ? fmt(agg.asks[0][0] - agg.bids[0][0]) : "—"}${fin(agg.spread) ? " · raw top spread " + fmt(agg.spread) : ""}${agg.crossed ? " · crossed" : agg.locked ? " · locked" : ""}</td></tr>`])
                .concat(bidRows.map(r => ladderRow(r, "bid"))))}
            <h3 style="margin:18px 0 8px">Whale prints ${printsAreWhales ? "(≥ $100k)" : "(largest recent — none ≥ $100k in window)"}</h3>
            ${prints.length ? table(["Time", "Side", "USD value", "Price", "Venue · market"],
              prints.slice(0, 10).map(w => `<tr class="ladder"><td>${tstr(w.time)}</td>
                <td style="color:${w.isBuyerMaker ? PURPLE : GREEN}">${w.isBuyerMaker ? "Sell" : "Buy"}</td>
                <td>${usd(w.usd)}</td><td>${fmt(w.price)}</td><td>${esc(w.venue || "")}${w.market ? " · " + esc(w.market) : ""}</td></tr>`))
              : note("No trade prints available from this browser right now.")}
            ${clusterList.length ? note("Largest aggregated cluster in the recent tape: " + usd(clusterList[0].usd) +
              " " + clusterList[0].side + " near " + fmt(clusterList[0].price) + " (" + clusterList[0].n + " prints). Bubbles draw at ≥ " + usd(S.whaleMin) + ".") : ""}
            <h3 style="margin:18px 0 8px">Liquidations <span class="small muted">(Binance futures — perpetuals only${S.market === "spot" ? ", shown as perp context in Spot mode" : ""})</span></h3>
            <div id="of-liq"><p class="muted small">Connecting to the liquidation stream…</p></div>
            <p class="small" style="margin-top:10px"><b>Estimated liquidation levels</b> <span class="muted">(perpetuals model: isolated-margin wipeout prices by leverage, not exchange data${S.market === "spot" ? "; spot has no liquidation levels" : ""})</span></p>
            ${table(["Leverage", "Long liq ≈", "Short liq ≈"],
              liqLevels.map(l => `<tr class="ladder"><td>${l.lev}×</td><td style="color:${PURPLE}">${fmt(l.long)}</td><td class="pos">${fmt(l.short)}</td></tr>`))}
            <h3 style="margin:18px 0 8px">Alerts</h3>
            <div style="display:flex;gap:12px;flex-wrap:wrap" id="of-alerts">
              ${[["whale", "Whale ≥ threshold"], ["liq", "Liq cascade"], ["wall", "New wall"], ["div", "CVD divergence"]]
                .map(([key, label]) => `<label class="small"><input type="checkbox" data-alert="${key}" ${S.alerts[key] ? "checked" : ""}> ${label}</label>`).join("")}
            </div>
            <div id="of-alert-log">${S.alertLog.length ? S.alertLog.map(a => `<p class="small">${esc(a)}</p>`).join("") : note("No alerts fired yet this session.")}</div>
          </div>
        </div>`;
        wireSeg(out, "of-cvd-anchor", v => { S.cvdAnchor = v; update(); });
        wireSeg(out, "of-vp-tab", v => { S.vpTab = v; update(); });
        wireSeg(out, "of-ladder", v => { S.ladderRange = +v; update(); });
        out.querySelectorAll("[data-alert]").forEach(cb => cb.onchange = async () => {
          S.alerts[cb.dataset.alert] = cb.checked;
          if (cb.checked) await askNotify();
        });
        const vwapLine = (p, color) => {
          const start = anchorStart(p);
          const idx = vis.findIndex(c => c.time >= start);
          const val = vwaps[p] && vwaps[p].value;
          return idx >= 0
            ? { data: ind.anchoredVwap(vis, idx), color, label: p + " VWAP" }
            : (fin(val) ? null : null);
        };
        const overlays = [vwapLine("D", "#22d3ee"), vwapLine("W", "#f5b544"), vwapLine("M", "#a78bfa")].filter(Boolean);
        const hlines = ["D", "W", "M"].map(p => {
          const start = anchorStart(p), val = vwaps[p] && vwaps[p].value;
          return fin(val) && vis.findIndex(c => c.time >= start) < 0
            ? { value: val, color: "#64769a", label: p + " VWAP " + CH.fmtPrice(val) } : null;
        }).filter(Boolean);
        drawCandles(out.querySelector("#of-price"), vis, overlays,
          { height: 400, window: 90, bubbles, hlines });
        drawLines(out.querySelector("#of-cvd"),
          [{ data: cvdVis, color: "#22d3ee", label: "CVD $", type: "area", fill: "rgba(34,211,238,.13)" }],
          { height: 190, zero: true, times: vis.map(c => c.time), yFmt: v => "$" + CH.fmtCompact(v) });
        if (curSess) CH.drawProfile(out.querySelector("#of-vp"), curSess.vp,
          { height: 240, price, naked: naked.map(s => s.vp.poc) });
        /* alerts evaluation */
        const fire = msg => {
          S.alertLog.unshift(new Date().toLocaleTimeString() + " — " + msg);
          notify("FFT Order Flow", msg);
          const log = out.querySelector("#of-alert-log");
          if (log) log.innerHTML = S.alertLog.slice(0, 8).map(a => `<p class="small">${esc(a)}</p>`).join("");
        };
        if (S.alerts.whale && bubbles.length) fire(bubbles.length + " whale cluster(s) ≥ " + usd(S.whaleMin) + " on " + S.symbol);
        if (S.alerts.div && (div.bear || div.bull)) fire((div.bear ? "Bearish" : "Bullish") + " CVD divergence on " + S.symbol);
        if (S.alerts.wall && allQty.some(q => medQty > 0 && q >= medQty * 3)) fire("Depth wall ≥3× median size within ±" + S.ladderRange + "%");
        /* liquidation stream */
        const liqEl = out.querySelector("#of-liq");
        const liqRows = []; let liqLong = 0, liqShort = 0;
        if (x && x.liquidations) {
          const close = x.liquidations(S.symbol,
            ev => {
              liqRows.unshift(ev); if (liqRows.length > 10) liqRows.pop();
              if (ev.side === "SELL") liqLong += ev.usd; else liqShort += ev.usd;
              if (S.alerts.liq && ev.usd >= 1e6) fire("Liquidation cascade print " + usd(ev.usd) + " " + ev.side);
              if (document.body.contains(liqEl)) liqEl.innerHTML =
                `<p class="small">Since open: <span style="color:${PURPLE}">longs liquidated ${usd(liqLong)}</span> · <span class="pos">shorts liquidated ${usd(liqShort)}</span></p>` +
                table(["Time", "Side", "USD value", "Price"], liqRows.map(r =>
                  `<tr class="ladder"><td>${tstr(r.time)}</td><td style="color:${r.side === "SELL" ? PURPLE : GREEN}">${r.side === "SELL" ? "Long liq" : "Short liq"}</td><td>${usd(r.usd)}</td><td>${fmt(r.price)}</td></tr>`));
            },
            st => {
              if (document.body.contains(liqEl) && !liqRows.length)
                liqEl.innerHTML = `<p class="muted small">${st === "live"
                  ? "Stream live — waiting for the next forced close on " + esc(S.symbol) + "."
                  : "Liquidation stream unavailable from this browser/region right now; estimated levels below still apply."}</p>`;
            });
          el.__fftCleanup = () => { try { close(); } catch (e) {} };
        } else if (liqEl) liqEl.innerHTML = `<p class="muted small">Liquidation stream unavailable.</p>`;
      }
      await update();
      every(el, 60000, update);
    }
  };

  /* ================================================================
     2. ADVANCED OF CHART — canvas footprint flagship
     ================================================================ */
  const FP_TFS = ["1m", "3m", "5m", "15m", "30m", "1h"];
  const fpStore = {
    load(key, fallback) { try { return JSON.parse(localStorage.getItem(key) || "null") || fallback; } catch (e) { return fallback; } },
    save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
  };
  async function footprintData(symbol, tf, market, maxCandles) {
    const k = await K(symbol, tf, maxCandles + 6, market);
    const candles = k.slice(-maxCandles);
    if (!candles.length) return { candles: [], trades: [], grid: [], coverage: 0,
      complete: false, source: k.source, market };
    const start = candles[0].time, end = Date.now();
    let trades = [];
    try {
      trades = await A.aggTradesRange(symbol, start, end, NEW_API ? { market, maxTrades: 40000 } : 1000);
    } catch (e) { trades = []; }
    if (!trades || !trades.length) {
      try { trades = await A.aggTrades(symbol, 1000, NEW_API ? { market } : undefined); } catch (e) { trades = []; }
      if (trades) trades.complete = false; /* recent-tape fallback */
    }
    /* Propagate tape completeness/source (audit B-H4): previously
       .complete was discarded and capped/fallback/demo tape looked
       identical to complete tape. */
    const tapeMeta = { complete: !!(trades && trades.complete),
      capped: !!(trades && trades.capped),
      source: trades && trades.source, market,
      demo: (trades && trades.source === "demo") || k.source === "demo" };
    trades = (trades || []).filter(t => t.time >= start && t.time <= end);
    const lo = Math.min.apply(null, candles.map(c => c.low));
    const hi = Math.max.apply(null, candles.map(c => c.high));
    return { candles, trades, lo, hi, ...tapeMeta, candleSource: k.source };
  }
  function buildGrid(candles, trades, tf, rowsTarget, plotH) {
    const lo0 = Math.min.apply(null, candles.map(c => c.low));
    const hi0 = Math.max.apply(null, candles.map(c => c.high));
    let step = CH.niceRowStep(hi0 - lo0, rowsTarget);
    let lo = Math.floor(lo0 / step) * step;
    let rows = Math.max(6, Math.ceil((hi0 - lo) / step));
    while (plotH / rows < 12 && rows > 8) { step *= 2; lo = Math.floor(lo0 / step) * step; rows = Math.ceil((hi0 - lo) / step); }
    const tfMs = TF_MS[tf] || 36e5;
    const grid = candles.map(() => Array.from({ length: rows }, () => ({ buy: 0, sell: 0 })));
    const covered = new Set();
    trades.forEach(t => {
      const ci = candles.findIndex(c => t.time >= c.time && t.time < c.time + tfMs);
      if (ci < 0) return; /* never clamp tape into the wrong candle */
      const ri = Math.min(rows - 1, Math.max(0, Math.floor((t.price - lo) / step)));
      const usdV = t.qty * t.price;
      if (t.isBuyerMaker) grid[ci][ri].sell += usdV; else grid[ci][ri].buy += usdV;
      covered.add(ci);
    });
    return { grid, lo, step, rows, covered: covered.size };
  }
  function drawFootprint(cv, data, S, geomOut) {
    const { candles, trades, tf } = data;
    const height = S.height || 560;
    const { ctx, w, h } = CH.setup(cv, height);
    const C = CH.colors();
    if (!candles.length) { ctx.fillStyle = C.axis; ctx.font = "11px monospace"; ctx.fillText("No candle data", 12, 24); return null; }
    const headerH = 30, footerH = 52;
    ctx.font = "11px 'JetBrains Mono', monospace";
    const gutterW = CH.axisGutter(candles.map(c => CH.fmtPrice(c.high)), s => ctx.measureText(s).width, 52, 104);
    const gutterX = w - gutterW;
    const plot = { x: 4, y: headerH, w: gutterX - 4, h: h - headerH - footerH };
    const { grid, lo, step, rows, covered } = buildGrid(candles, trades, tf, S.rowsTarget, plot.h);
    const hi = lo + step * rows;
    const y = CH.linearScale(lo, hi, plot.y + plot.h, plot.y);
    const rowH = plot.h / rows;
    const colW = plot.w / candles.length;
    const x = i => plot.x + colW * i;
    const imb = CH.imbalanceRuns(grid, 3);
    let maxAbsDelta = 1, maxVol = 1;
    grid.forEach(col => col.forEach(cell => {
      maxAbsDelta = Math.max(maxAbsDelta, Math.abs(cell.buy - cell.sell));
      maxVol = Math.max(maxVol, cell.buy + cell.sell);
    }));
    const stats = ind.barStats(candles);
    /* rows + price gutter */
    for (let r = 0; r < rows; r++) {
      const yTop = y(lo + step * (r + 1));
      if (r % 2 === 0) { ctx.fillStyle = "rgba(148,163,184,.045)"; ctx.fillRect(plot.x, yTop, plot.w, rowH); }
      ctx.strokeStyle = "rgba(148,163,184,.09)";
      ctx.beginPath(); ctx.moveTo(plot.x, yTop + 0.5); ctx.lineTo(plot.x + plot.w, yTop + 0.5); ctx.stroke();
      if (rowH >= 13 || r % 2 === 0) {
        ctx.fillStyle = C.axis; ctx.font = "10.5px 'JetBrains Mono', monospace"; ctx.textAlign = "left";
        ctx.fillText(CH.fmtPrice(lo + step * (r + 0.5)), gutterX + 6, yTop + rowH / 2 + 3.5);
      }
    }
    const compactUsd = v => v === 0 ? "·" : CH.fmtCompact(v);
    candles.forEach((c, ci) => {
      const cx = x(ci);
      const col = grid[ci];
      let pocRow = -1, pocVol = 0;
      col.forEach((cell, r) => { const v = cell.buy + cell.sell; if (v > pocVol) { pocVol = v; pocRow = r; } });
      const hasTape = col.some(cell => cell.buy + cell.sell > 0);
      /* header */
      ctx.fillStyle = C.text; ctx.font = "600 10.5px 'JetBrains Mono', monospace"; ctx.textAlign = "center";
      ctx.fillText(tstr(c.time), cx + colW / 2, 13);
      ctx.fillStyle = c.close >= c.open ? C.up : C.down;
      ctx.fillText(CH.fmtPrice(c.close), cx + colW / 2, 26);
      /* candle range outline */
      ctx.strokeStyle = c.close >= c.open ? "rgba(22,199,132,.5)" : "rgba(234,57,67,.5)";
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 1.5, y(c.high), colW - 3, Math.max(2, y(c.low) - y(c.high)));
      if (!hasTape) {
        ctx.save();
        ctx.translate(cx + colW / 2, plot.y + plot.h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillStyle = "rgba(148,163,184,.55)"; ctx.font = "10px Inter, sans-serif"; ctx.textAlign = "center";
        ctx.fillText("no tape in window", 0, 3);
        ctx.restore();
      }
      col.forEach((cell, r) => {
        const yTop = y(lo + step * (r + 1));
        const vol = cell.buy + cell.sell, delta = cell.buy - cell.sell;
        if (vol > 0) {
          if (S.mode === "bidask") {
            const half = (colW - 3) / 2;
            ctx.fillStyle = `rgba(168,85,247,${0.10 + 0.55 * Math.min(1, cell.sell / maxVol * 2)})`;
            ctx.fillRect(cx + 1.5, yTop + 0.5, half, rowH - 1);
            ctx.fillStyle = `rgba(22,199,132,${0.10 + 0.55 * Math.min(1, cell.buy / maxVol * 2)})`;
            ctx.fillRect(cx + 1.5 + half, yTop + 0.5, half, rowH - 1);
          } else if (S.mode === "volume") {
            ctx.fillStyle = `rgba(34,211,238,${0.06 + 0.6 * vol / maxVol})`;
            ctx.fillRect(cx + 1.5, yTop + 0.5, colW - 3, rowH - 1);
          } else {
            const a = 0.08 + 0.62 * Math.min(1, Math.abs(delta) / maxAbsDelta);
            ctx.fillStyle = delta >= 0 ? `rgba(22,199,132,${a})` : `rgba(168,85,247,${a})`;
            ctx.fillRect(cx + 1.5, yTop + 0.5, colW - 3, rowH - 1);
          }
        }
        if (r === pocRow && vol > 0) {
          ctx.strokeStyle = C.amber; ctx.lineWidth = 1.4;
          ctx.strokeRect(cx + 2.5, yTop + 1, colW - 5, rowH - 2);
          ctx.lineWidth = 1;
        }
        const buyImb = imb.buyImb.has(ci + ":" + r), sellImb = imb.sellImb.has(ci + ":" + r);
        if (buyImb || sellImb) {
          ctx.strokeStyle = buyImb ? C.up : C.sellPurple; ctx.lineWidth = 1.6;
          ctx.strokeRect(cx + 2, yTop + 1, colW - 4, rowH - 2);
          ctx.lineWidth = 1;
        }
        if (vol > 0 && rowH >= 11 && colW >= 40) {
          ctx.font = (buyImb || sellImb ? "700 " : "") + "10px 'JetBrains Mono', monospace";
          ctx.textAlign = "center";
          if (S.mode === "bidask") {
            ctx.fillStyle = "#e9d5ff";
            ctx.fillText(compactUsd(cell.sell), cx + colW * 0.27, yTop + rowH / 2 + 3.5);
            ctx.fillStyle = "#bbf7d0";
            ctx.fillText(compactUsd(cell.buy), cx + colW * 0.74, yTop + rowH / 2 + 3.5);
          } else if (S.mode === "volume") {
            ctx.fillStyle = "#e2e8f0";
            ctx.fillText(compactUsd(vol), cx + colW / 2, yTop + rowH / 2 + 3.5);
          } else {
            ctx.fillStyle = delta >= 0 ? "#bbf7d0" : "#e9d5ff";
            ctx.fillText((delta > 0 ? "+" : delta < 0 ? "−" : "") + compactUsd(Math.abs(delta)), cx + colW / 2, yTop + rowH / 2 + 3.5);
          }
        }
      });
      /* footer: delta / volume / buy-sell from candle stats (always real) */
      const s = stats[ci];
      ctx.textAlign = "center"; ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = s.delta === null ? C.axis : s.delta >= 0 ? C.up : C.sellPurple;
      ctx.fillText("Δ " + (s.delta === null ? "—" : (s.delta >= 0 ? "+" : "−") + CH.fmtCompact(Math.abs(s.delta))), cx + colW / 2, h - footerH + 14);
      ctx.fillStyle = C.axis;
      ctx.fillText("Vol " + CH.fmtCompact(s.volume), cx + colW / 2, h - footerH + 27);
      ctx.fillStyle = C.up;
      ctx.fillText(s.buyVol === null || s.buyVol === undefined ? "—" : CH.fmtCompact(s.buyVol), cx + colW * 0.27, h - footerH + 40);
      ctx.fillStyle = C.sellPurple;
      ctx.fillText(s.sellVol === null || s.sellVol === undefined ? "—" : CH.fmtCompact(s.sellVol), cx + colW * 0.74, h - footerH + 40);
    });
    ctx.fillStyle = C.axis; ctx.font = "9.5px Inter, sans-serif"; ctx.textAlign = "left";
    ctx.fillText("Δ / Vol / buy·sell", 2, h - 2);
    /* stacked imbalance labels + lines until retest */
    imb.stacks.forEach(st => {
      const midPrice = lo + step * ((st.from + st.to) / 2 + 0.5);
      const yy = y(midPrice);
      let endX = plot.x + plot.w;
      for (let ci = st.candle + 1; ci < candles.length; ci++) {
        if (candles[ci].low <= midPrice && midPrice <= candles[ci].high) { endX = x(ci); break; }
      }
      ctx.strokeStyle = st.side === "buy" ? C.up : C.sellPurple;
      ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x(st.candle) + colW, yy); ctx.lineTo(endX, yy); ctx.stroke();
      ctx.setLineDash([]); ctx.lineWidth = 1;
      ctx.fillStyle = st.side === "buy" ? C.up : C.sellPurple;
      ctx.font = "700 10px Inter, sans-serif"; ctx.textAlign = "left";
      ctx.fillText("SI", x(st.candle) + colW + 3, yy - 4);
    });
    const geom = { plot, gutterX, gutterW, y, x, colW, rowH, lo, step, rows, grid, candles, covered, w, h };
    if (geomOut) Object.assign(geomOut, geom);
    if (S.onDraw) S.onDraw(ctx, geom);
    return geom;
  }

  const footprintTool = {
    id: "footprint", name: "Advanced OF Chart",
    tags: ["Footprint", "Liquidity heatmap", "Aggregated CVD", "36 drawing tools"],
    desc: "Full-window footprint chart — delta, bid×ask or volume per price row, stacked imbalances, liquidity heatmap, aggregated spot+futures CVD, session profile, 36 drawing tools, price alerts and 1/2/4 chart layouts. Green rows are market buying; purple rows are market selling.",
    related: ["order-flow", "volume-profile", "tpo", "confluence-zones"],
    stats: [["3", "Footprint views"], ["≥3×", "Stacked imbalance rule"], ["36", "Drawing tools"], ["1/2/4", "Chart layouts"]],
    guide: GUIDE("A footprint chart unpacks each candle into price rows: how much aggressive buying (green) and selling (purple) traded at every level. Diagonal imbalances of 3× or more are boxed; three or more in a row form a stacked imbalance (SI) whose line extends until price trades back through it. The amber box is each candle's point of control.",
      ["Buy imbalances stacked upward show aggressive buyers stepping in repeatedly — support until proven otherwise.",
       "Heavy purple selling into a level that refuses to drop suggests absorption by a larger buyer.",
       "The liquidity heatmap records depth snapshots on this device and keeps an archive across reloads (about 2.5 hours at a 12-second cadence, pruned after 72 hours); earlier depth does not exist in public data, gaps where the tool was closed are shown blank, and nothing is interpolated.",
       "36 drawing tools — lines, channels, shapes, Fibonacci/Gann, measure/position and annotations — with selection, drag-to-move, undo/redo and per-symbol persistence on this device.",
       "Drawings and alerts are saved per symbol on this device. Footprint history is rebuilt from the public trade archive; candles outside the returned tape are marked 'no tape' rather than filled with invented trades.",
       "The DOM and liquidity heatmap use the aggregated spot book (labeled spot) in both market modes; footprint rows themselves follow the selected market. Tape coverage states whether the returned tape was complete, capped (newest trades kept) or a recent-tape fallback."],
      [["Which timeframes?", "Footprints run on 1m–1h. Higher timeframes need a recorded tape (backend) to fill honestly."],
       ["What does SI mean?", "Stacked imbalance: at least three consecutive diagonal imbalances (≥3×) in one candle. The dashed line marks the stack until price revisits it."],
       ["Why is a candle marked 'no tape'?", "The public trade archive returned no trades inside that candle's window. We show the candle's real delta/volume in the footer instead of fabricating rows."],
       ...stdFaq("Advanced OF Chart")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT",
        tf: FP_TFS.includes(ctx.tf) ? ctx.tf : "15m", market: ctx.market || "futures",
        mode: "delta", rowsTarget: 36, layout: 1, tool: "cursor",
        profileMode: "session", cvdSpot: true, cvdFut: true,
        drawGroup: "Lines", drawColor: "#f5b544", drawWidth: 1.6,
        showDrawings: true, selectedId: null,
        panes: [{ symbol: ctx.symbol || "BTCUSDT", tf: "15m" },
                { symbol: "ETHUSDT", tf: "15m" }, { symbol: "SOLUSDT", tf: "15m" },
                { symbol: "BNBUSDT", tf: "15m" }],
        heatSnaps: [], heatStart: Date.now(), heatArchivedAt: 0, oiStart: null };
      S.panes[0] = { symbol: S.symbol, tf: S.tf };
      if (!window.FFT_DRAW) {
        el.innerHTML = emptyState("Chart module failed to load",
          "assets/drawings.js did not load, so the Advanced OF Chart cannot start. Reload the page; no data was changed.");
        return;
      }
      const drawingsAll = window.FFT_DRAW.sanitizeDrawings(fpStore.load("fft_drawings_v4", {}));
      const alertsAll = fpStore.load("fft_alerts_v4", {});
      const symId = uid("fp-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Timeframe")}${segHtml("fp-tf", FP_TFS, S.tf)}
        ${ctlLabel("Market")}${segHtml("fp-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}
        ${ctlLabel("View")}${segHtml("fp-mode", [["delta", "Delta"], ["bidask", "Bid × Ask"], ["volume", "Volume"]], S.mode)}
        ${ctlLabel("Rows")}${segHtml("fp-rows", [[24, "Coarse"], [36, "Normal"], [52, "Fine"]], S.rowsTarget)}
        ${ctlLabel("Layout")}${segHtml("fp-layout", [[1, "1"], [2, "2"], [4, "4"]], S.layout)}
        <button class="btn small ghost" id="fp-refresh">Refresh</button>`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; S.panes[0].symbol = v; resetForSymbol(); update(); });
      wireSeg(bar, "fp-tf", v => { S.tf = v; S.panes[0].tf = v; update(); });
      wireSeg(bar, "fp-market", v => { S.market = v; update(); });
      wireSeg(bar, "fp-mode", v => { S.mode = v; update(false); });
      wireSeg(bar, "fp-rows", v => { S.rowsTarget = +v; update(false); });
      wireSeg(bar, "fp-layout", v => { S.layout = +v; update(); });
      bar.querySelector("#fp-refresh").onclick = () => { clearAllCaches(); update(); };

      const maxCandlesFor = tf => ({ "1m": 36, "3m": 30, "5m": 26, "15m": 18, "30m": 12, "1h": 8 }[tf] || 14);
      let mainGeom = null, mainData = null;

      /* ---------- drawing tools (36) + selection/history ---------- */
      const DR = window.FFT_DRAW;
      const drawList = () => drawingsAll[S.symbol] || (drawingsAll[S.symbol] = []);
      const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
      let draft = null;          /* in-progress drawing {type,pts,awaiting} */
      let hoverPt = null;        /* {t,p,mx,my} for click-click preview */
      let dragState = null;      /* move / anchor / freehand drag */
      let pendingText = null;    /* drawing awaiting its label text */
      const history = DR.createHistory(60);
      history.record(JSON.stringify(drawList()));
      const hexA = (hex, a) => {
        const n = parseInt(String(hex || "#f5b544").slice(1), 16);
        return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
      };
      const fmtDur = ms => {
        ms = Math.abs(ms);
        const m = Math.round(ms / 60000);
        if (m < 1) return Math.round(ms / 1000) + "s";
        if (m < 60) return m + "m";
        if (m < 1440) return Math.floor(m / 60) + "h " + (m % 60) + "m";
        return Math.floor(m / 1440) + "d " + Math.floor(m % 1440 / 60) + "h";
      };
      const fmtBars = b => b === null || !fin(b) ? "—"
        : (Math.abs(b) % 1 ? b.toFixed(1) : String(Math.round(b))) + " bars";
      function saveDrawings(record) {
        drawingsAll[S.symbol] = drawList().slice(-DR.MAX_PER_SYMBOL);
        fpStore.save("fft_drawings_v4", drawingsAll);
        if (record !== false) history.record(JSON.stringify(drawList()));
      }
      function commitDrawings() { saveDrawings(); redrawMain(); renderSideLists(); refreshDrawbar(); }
      function addDrawing(d) {
        d.id = d.id || newId();
        d.color = d.color || S.drawColor;
        d.width = d.width || S.drawWidth;
        const clean = DR.validateDrawing(d);
        if (!clean) return null;
        clean.id = d.id;
        drawList().push(clean);
        S.selectedId = clean.id;
        commitDrawings();
        return clean;
      }
      function deleteSelected() {
        const list = drawList();
        const i = list.findIndex(d => d.id === S.selectedId);
        if (i < 0) return;
        list.splice(i, 1); S.selectedId = null; commitDrawings();
      }
      function restoreHistory(json) {
        if (json === null) return;
        try { drawingsAll[S.symbol] = DR.sanitizeDrawings({ [S.symbol]: JSON.parse(json) })[S.symbol] || []; }
        catch (e) { return; }
        S.selectedId = null;
        fpStore.save("fft_drawings_v4", drawingsAll);
        redrawMain(); renderSideLists(); refreshDrawbar();
      }
      /* time <-> x, anchored to real candle times (extrapolates outside) */
      function timeToX(t, geom) {
        const cs = geom.candles, tf = TF_MS[S.tf];
        if (!cs.length) return geom.plot.x;
        if (t < cs[0].time) return geom.plot.x + (t - cs[0].time) / tf * geom.colW;
        const last = cs[cs.length - 1];
        if (t >= last.time + tf) return geom.x(cs.length - 1) + (t - last.time) / tf * geom.colW;
        const ci = cs.findIndex(c => t >= c.time && t < c.time + tf);
        return ci >= 0 ? geom.x(ci) + geom.colW * (t - cs[ci].time) / tf
                       : geom.plot.x + (t - cs[0].time) / tf * geom.colW;
      }
      function xToTime(mx, geom) {
        const cs = geom.candles, tf = TF_MS[S.tf];
        const pos = (mx - geom.plot.x) / geom.colW, ci = Math.floor(pos);
        if (!cs.length) return Date.now();
        if (ci < 0) return cs[0].time + pos * tf;
        if (ci >= cs.length) return cs[cs.length - 1].time + (pos - (cs.length - 1)) * tf;
        return cs[ci].time + (pos - ci) * tf;
      }
      const pxOf = (pt, geom) => ({ x: timeToX(pt.t, geom), y: geom.y(pt.p) });

      function drawDrawings(ctx2, geom) {
        const C = CH.colors();
        const plot = geom.plot;
        const P = d => d.pts.map(q => pxOf(q, geom));
        function seg(a, b, color, width, dash) {
          ctx2.strokeStyle = color; ctx2.lineWidth = width || 1.6;
          ctx2.setLineDash(dash || []);
          ctx2.beginPath(); ctx2.moveTo(a.x, a.y); ctx2.lineTo(b.x, b.y); ctx2.stroke();
          ctx2.setLineDash([]);
        }
        function poly(pts, color, width, dash, close, fill) {
          if (pts.length < 2) return;
          ctx2.beginPath();
          pts.forEach((q, i) => i ? ctx2.lineTo(q.x, q.y) : ctx2.moveTo(q.x, q.y));
          if (close) ctx2.closePath();
          if (fill) { ctx2.fillStyle = fill; ctx2.fill(); }
          ctx2.strokeStyle = color; ctx2.lineWidth = width || 1.6;
          ctx2.setLineDash(dash || []); ctx2.stroke(); ctx2.setLineDash([]);
        }
        function label(text, x, y, color, align) {
          ctx2.font = "600 10.5px 'JetBrains Mono', monospace";
          ctx2.textAlign = align || "left";
          const w = ctx2.measureText(text).width;
          const bx = align === "center" ? x - w / 2 - 4 : align === "right" ? x - w - 8 : x - 4;
          ctx2.fillStyle = "rgba(8,10,16,.78)";
          ctx2.fillRect(bx, y - 11, w + 8, 15);
          ctx2.fillStyle = color || "#e2e8f0";
          ctx2.fillText(text, x, y);
        }
        function diamond(q, color, r) {
          ctx2.fillStyle = color; ctx2.beginPath();
          ctx2.moveTo(q.x, q.y - r); ctx2.lineTo(q.x + r, q.y);
          ctx2.lineTo(q.x, q.y + r); ctx2.lineTo(q.x - r, q.y);
          ctx2.closePath(); ctx2.fill();
        }
        const hLineAt = (p, color, width, dash, x0) =>
          seg({ x: x0 === undefined ? plot.x : x0, y: geom.y(p) },
              { x: plot.x + plot.w, y: geom.y(p) }, color, width, dash);

        function renderOne(d, isDraft) {
          const color = d.color || "#f5b544", wdt = d.width || 1.6;
          const pts = P(d), a = pts[0], b = pts[1];
          ctx2.lineJoin = "round"; ctx2.lineCap = "round";
          switch (d.type) {
            case "trendline": if (b) seg(a, b, color, wdt); break;
            case "ray": case "extended": {
              if (!b) break;
              const cl = DR.clipLine(a, b, plot, d.type === "ray" ? "ray" : "line");
              if (cl) seg(cl[0], cl[1], color, wdt);
              break;
            }
            case "hline":
              hLineAt(d.pts[0].p, color, wdt);
              label(CH.fmtPrice(d.pts[0].p), plot.x + 6, a.y - 5, color);
              break;
            case "hray":
              seg(a, { x: plot.x + plot.w, y: a.y }, color, wdt);
              label(CH.fmtPrice(d.pts[0].p), Math.max(plot.x + 6, a.x + 6), a.y - 5, color);
              break;
            case "vline":
              seg({ x: a.x, y: plot.y }, { x: a.x, y: plot.y + plot.h }, color, wdt);
              label(dtstr(d.pts[0].t), a.x + 5, plot.y + 14, color);
              break;
            case "cross":
              hLineAt(d.pts[0].p, color, wdt);
              seg({ x: a.x, y: plot.y }, { x: a.x, y: plot.y + plot.h }, color, wdt);
              label(CH.fmtPrice(d.pts[0].p) + " · " + dtstr(d.pts[0].t), a.x + 7, a.y - 6, color);
              break;
            case "infoline": {
              if (!b) break;
              seg(a, b, color, wdt);
              const m = DR.measureStats(d.pts[0], d.pts[1], TF_MS[S.tf]);
              label(`${m.dPrice >= 0 ? "+" : ""}${CH.fmtPrice(m.dPrice)} (${pct(m.dPct)}) · ${fmtBars(m.bars)}`,
                (a.x + b.x) / 2, (a.y + b.y) / 2 - 8, color, "center");
              break;
            }
            case "channel": {
              if (pts.length < 3) { if (b) seg(a, b, color, wdt, [5, 4]); break; }
              const ch = DR.channelLines(d.pts[0], d.pts[1], d.pts[2]);
              const e1 = ch.edge1.map(q => pxOf(q, geom)), e2 = ch.edge2.map(q => pxOf(q, geom));
              poly([e1[0], e1[1], e2[1], e2[0]], color, wdt, null, true, hexA(color, 0.08));
              const mid = ch.mid.map(q => pxOf(q, geom));
              seg(mid[0], mid[1], color, 1, [4, 4]);
              break;
            }
            case "regression": {
              if (!b) break;
              const reg = DR.regressionChannel(geom.candles, d.pts[0].t, d.pts[1].t);
              if (!reg) {
                ctx2.strokeStyle = color; ctx2.setLineDash([5, 4]); ctx2.lineWidth = 1.2;
                ctx2.strokeRect(Math.min(a.x, b.x), plot.y + 6, Math.abs(b.x - a.x), 26);
                ctx2.setLineDash([]);
                label("Regression: need ≥3 closes in range", Math.min(a.x, b.x) + 6, plot.y + 24, color);
                break;
              }
              const x0 = timeToX(reg.from, geom), x1 = timeToX(reg.to, geom);
              const lineAt = k => [{ x: x0, y: geom.y(reg.at(reg.from) + k * reg.sigma) },
                                   { x: x1, y: geom.y(reg.at(reg.to) + k * reg.sigma) }];
              const up1 = lineAt(1), dn1 = lineAt(-1);
              poly([up1[0], up1[1], dn1[1], dn1[0]], hexA(color, 0.5), 1, null, true, hexA(color, 0.07));
              seg(lineAt(0)[0], lineAt(0)[1], color, wdt);
              seg(up1[0], up1[1], color, 1); seg(dn1[0], dn1[1], color, 1);
              seg(lineAt(2)[0], lineAt(2)[1], hexA(color, 0.55), 1, [4, 4]);
              seg(lineAt(-2)[0], lineAt(-2)[1], hexA(color, 0.55), 1, [4, 4]);
              const slopeBar = reg.slope * TF_MS[S.tf];
              label(`Reg n=${reg.n} σ=${CH.fmtPrice(reg.sigma)} slope/bar ${slopeBar >= 0 ? "+" : ""}${CH.fmtPrice(slopeBar)}`,
                Math.min(x0, x1) + 6, plot.y + 16, color);
              break;
            }
            case "pitchfork": {
              if (pts.length < 3) { if (b) seg(a, b, color, wdt, [5, 4]); break; }
              const pf = DR.pitchforkLines(d.pts[0], d.pts[1], d.pts[2]);
              const m = pf.median.map(q => pxOf(q, geom));
              const tb = pf.tineB.map(q => pxOf(q, geom)), tc = pf.tineC.map(q => pxOf(q, geom));
              poly([tb[0], tb[1], tc[1], tc[0]], hexA(color, 0.4), 1, null, true, hexA(color, 0.06));
              seg(m[0], m[1], color, wdt); seg(tb[0], tb[1], color, wdt); seg(tc[0], tc[1], color, wdt);
              seg(pts[1], pts[2], hexA(color, 0.6), 1, [4, 4]);
              break;
            }
            case "rect": {
              if (!b) break;
              const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
              ctx2.fillStyle = hexA(color, 0.12);
              ctx2.fillRect(x, y, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
              ctx2.strokeStyle = color; ctx2.lineWidth = wdt;
              ctx2.strokeRect(x, y, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
              const m = DR.measureStats(d.pts[0], d.pts[1], TF_MS[S.tf]);
              label(`${pct(m.dPct)} · ${fmtBars(m.bars)}`, x + 6, y + 15, color);
              break;
            }
            case "ellipse": {
              if (!b) break;
              ctx2.beginPath();
              ctx2.ellipse((a.x + b.x) / 2, (a.y + b.y) / 2,
                Math.abs(b.x - a.x) / 2, Math.abs(b.y - a.y) / 2, 0, 0, Math.PI * 2);
              ctx2.fillStyle = hexA(color, 0.10); ctx2.fill();
              ctx2.strokeStyle = color; ctx2.lineWidth = wdt; ctx2.stroke();
              break;
            }
            case "triangle":
              if (pts.length >= 2) poly(pts, color, wdt, pts.length < 3 ? [5, 4] : null,
                pts.length === 3, pts.length === 3 ? hexA(color, 0.10) : null);
              break;
            case "arc": {
              if (pts.length < 3) { poly(pts, color, wdt, [5, 4]); break; }
              const circ = DR.circumcircle(pts[0], pts[1], pts[2]);
              if (!circ) { poly(pts, color, wdt); break; }
              const ang = q => Math.atan2(q.y - circ.cy, q.x - circ.cx);
              const a0 = ang(pts[0]), a1 = ang(pts[1]), a2 = ang(pts[2]);
              const norm = x => (x % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
              const ccwPasses = norm(a1 - a0) <= norm(a2 - a0);
              ctx2.beginPath();
              ctx2.arc(circ.cx, circ.cy, circ.r, a0, a2, !ccwPasses);
              ctx2.strokeStyle = color; ctx2.lineWidth = wdt; ctx2.stroke();
              break;
            }
            case "curve": {
              if (pts.length < 3) { poly(pts, color, wdt, [5, 4]); break; }
              seg(pts[0], pts[1], hexA(color, 0.45), 1, [3, 4]);
              seg(pts[1], pts[2], hexA(color, 0.45), 1, [3, 4]);
              ctx2.beginPath(); ctx2.moveTo(pts[0].x, pts[0].y);
              ctx2.quadraticCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y);
              ctx2.strokeStyle = color; ctx2.lineWidth = wdt; ctx2.stroke();
              break;
            }
            case "path": poly(pts, color, wdt, isDraft ? [6, 4] : null); break;
            case "brush": poly(pts, color, wdt * 1.5); break;
            case "highlighter": poly(pts, hexA(color, 0.28), Math.max(9, wdt * 6)); break;
            case "fib": {
              if (!b) break;
              const levels = DR.fibRetracement(d.pts[0], d.pts[1]);
              const gp = levels.filter(l => l.r === 0.618 || l.r === 0.65);
              ctx2.fillStyle = hexA(color, 0.13);
              ctx2.fillRect(plot.x, Math.min(geom.y(gp[0].p), geom.y(gp[1].p)),
                plot.w, Math.abs(geom.y(gp[0].p) - geom.y(gp[1].p)));
              seg(a, b, hexA(color, 0.5), 1, [3, 4]);
              levels.forEach(l => {
                const hot = l.r === 0.618 || l.r === 0.65;
                hLineAt(l.p, hot ? color : "rgba(148,163,184,.65)", hot ? wdt : 1);
                label((l.r * 100).toFixed(1) + "% " + CH.fmtPrice(l.p),
                  plot.x + 6, geom.y(l.p) - 3, hot ? color : "#94a3b8");
              });
              break;
            }
            case "fibext": {
              if (pts.length < 3) { poly(pts, color, wdt, [5, 4]); break; }
              poly(pts, hexA(color, 0.55), 1, [3, 4]);
              DR.fibExtension(d.pts[0], d.pts[1], d.pts[2]).forEach(l => {
                const hot = l.r === 1.618 || l.r === 1;
                hLineAt(l.p, hot ? color : "rgba(148,163,184,.65)", hot ? wdt : 1, null, pts[2].x);
                label((l.r * 100).toFixed(1) + "% " + CH.fmtPrice(l.p),
                  Math.max(plot.x + 6, pts[2].x + 6), geom.y(l.p) - 3, hot ? color : "#94a3b8");
              });
              break;
            }
            case "fibtime": {
              if (!b) break;
              seg(a, b, hexA(color, 0.55), 1, [3, 4]);
              DR.fibTimeZones(d.pts[0], d.pts[1]).forEach(z => {
                const x = timeToX(z.t, geom);
                if (x < plot.x || x > plot.x + plot.w) return;
                seg({ x, y: plot.y }, { x, y: plot.y + plot.h },
                  z.n === 0 ? color : "rgba(148,163,184,.55)", z.n === 0 ? wdt : 1);
                label(String(z.n), x + 3, plot.y + 14, color);
              });
              break;
            }
            case "fibfan": {
              if (!b) break;
              seg(a, b, hexA(color, 0.45), 1, [3, 4]);
              DR.fibFan(d.pts[0], d.pts[1]).forEach(f => {
                const through = pxOf(f.through, geom);
                const cl = DR.clipLine(a, through, plot, "ray");
                if (cl) seg(cl[0], cl[1], color, wdt);
                label((f.r * 100).toFixed(1) + "%", through.x + 5, through.y - 4, color);
              });
              break;
            }
            case "fibarcs": {
              if (!b) break;
              const r = Math.hypot(b.x - a.x, b.y - a.y);
              const dir = Math.atan2(b.y - a.y, b.x - a.x);
              [0.382, 0.5, 0.618, 0.786, 1].forEach(k => {
                ctx2.beginPath();
                ctx2.arc(a.x, a.y, r * k, dir - Math.PI / 2, dir + Math.PI / 2);
                ctx2.strokeStyle = k === 0.618 ? color : "rgba(148,163,184,.7)";
                ctx2.lineWidth = k === 0.618 ? wdt : 1; ctx2.stroke();
                label((k * 100).toFixed(1) + "%", a.x + Math.cos(dir) * r * k + 4,
                  a.y + Math.sin(dir) * r * k - 4, color);
              });
              seg(a, b, hexA(color, 0.5), 1, [3, 4]);
              break;
            }
            case "gannfan": {
              if (!b) break;
              const vx = b.x - a.x, vy = b.y - a.y;
              DR.GANN_RATIOS.forEach(([tu, pu]) => {
                const through = { x: a.x + vx * tu, y: a.y + vy * pu };
                const cl = DR.clipLine(a, through, plot, "ray");
                if (!cl) return;
                const hot = tu === 1 && pu === 1;
                seg(cl[0], cl[1], hot ? color : "rgba(148,163,184,.6)", hot ? wdt : 1);
                label(pu + "×" + tu, cl[1].x - 4, cl[1].y - 4, hot ? color : "#94a3b8", "right");
              });
              break;
            }
            case "gannbox": {
              if (!b) break;
              const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
              const bw = Math.abs(b.x - a.x), bh = Math.abs(b.y - a.y);
              ctx2.fillStyle = hexA(color, 0.06); ctx2.fillRect(x, y, bw, bh);
              for (let i = 1; i < 8; i++) {
                seg({ x: x + bw * i / 8, y }, { x: x + bw * i / 8, y: y + bh }, "rgba(148,163,184,.35)", 1);
                seg({ x, y: y + bh * i / 8 }, { x: x + bw, y: y + bh * i / 8 }, "rgba(148,163,184,.35)", 1);
              }
              seg({ x, y }, { x: x + bw, y: y + bh }, hexA(color, 0.7), 1);
              seg({ x, y: y + bh }, { x: x + bw, y }, hexA(color, 0.7), 1);
              ctx2.strokeStyle = color; ctx2.lineWidth = wdt; ctx2.strokeRect(x, y, bw, bh);
              label("1/8 divisions", x + 6, y + 15, color);
              break;
            }
            case "measure": {
              if (!b) break;
              const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
              ctx2.fillStyle = hexA(color, 0.10);
              ctx2.fillRect(x, y, Math.abs(b.x - a.x), Math.abs(b.y - a.y));
              seg(a, b, color, wdt);
              const m = DR.measureStats(d.pts[0], d.pts[1], TF_MS[S.tf]);
              label(`${m.dPrice >= 0 ? "+" : ""}${CH.fmtPrice(m.dPrice)} (${pct(m.dPct)}) · ${fmtBars(m.bars)} · ${fmtDur(m.durationMs)}`,
                (a.x + b.x) / 2, Math.min(a.y, b.y) - 8, color, "center");
              break;
            }
            case "daterange": {
              if (!b) break;
              const x = Math.min(a.x, b.x);
              ctx2.fillStyle = hexA(color, 0.10);
              ctx2.fillRect(x, plot.y, Math.abs(b.x - a.x), plot.h);
              seg({ x: a.x, y: plot.y }, { x: a.x, y: plot.y + plot.h }, color, wdt);
              seg({ x: b.x, y: plot.y }, { x: b.x, y: plot.y + plot.h }, color, wdt);
              const m = DR.measureStats(d.pts[0], d.pts[1], TF_MS[S.tf]);
              label(`${fmtBars(Math.abs(m.bars))} · ${fmtDur(m.durationMs)}`,
                (a.x + b.x) / 2, plot.y + 16, color, "center");
              break;
            }
            case "pricerange": {
              if (!b) break;
              const y = Math.min(a.y, b.y);
              ctx2.fillStyle = hexA(color, 0.10);
              ctx2.fillRect(plot.x, y, plot.w, Math.abs(b.y - a.y));
              hLineAt(d.pts[0].p, color, wdt); hLineAt(d.pts[1].p, color, wdt);
              const m = DR.measureStats(d.pts[0], d.pts[1], TF_MS[S.tf]);
              label(`Δ ${CH.fmtPrice(Math.abs(m.dPrice))} (${pct(Math.abs(m.dPct))})`,
                plot.x + plot.w - 8, y + 16, color, "right");
              break;
            }
            case "longpos": case "shortpos": {
              const side = d.type === "longpos" ? "long" : "short";
              if (pts.length < 2) { diamond(a, color, 5); break; }
              const entry = d.pts[0].p, stop = d.pts[1].p;
              const target = pts.length > 2 ? d.pts[2].p : null;
              const x0 = Math.min.apply(null, pts.map(q => q.x));
              const x1 = Math.max(plot.x + plot.w, Math.max.apply(null, pts.map(q => q.x)) + 30);
              const yE = geom.y(entry), yS = geom.y(stop);
              ctx2.fillStyle = "rgba(234,57,67,.16)";
              ctx2.fillRect(x0, Math.min(yE, yS), Math.min(x1, plot.x + plot.w) - x0, Math.abs(yS - yE));
              if (target !== null) {
                const yT = geom.y(target);
                ctx2.fillStyle = "rgba(22,199,132,.16)";
                ctx2.fillRect(x0, Math.min(yE, yT), Math.min(x1, plot.x + plot.w) - x0, Math.abs(yT - yE));
                hLineAt(target, "#16c784", wdt, null, x0);
              }
              hLineAt(entry, color, wdt, null, x0);
              hLineAt(stop, "#ea3943", wdt, null, x0);
              if (target !== null) {
                const st = DR.positionStats(side, entry, stop, target);
                label(st.valid
                  ? `${side === "long" ? "Long" : "Short"} entry ${CH.fmtPrice(entry)} · TP ${CH.fmtPrice(target)} (${pct(st.targetPct)}) · SL ${CH.fmtPrice(stop)} (${pct(st.stopPct)}) · R:R ${st.rr.toFixed(2)}`
                  : `⚠ ${side} stop/target on the wrong side of entry`,
                  x0 + 6, Math.min(yE, yS, geom.y(target)) - 7, color);
              } else {
                label(`${side === "long" ? "Long" : "Short"} entry ${CH.fmtPrice(entry)} · SL ${CH.fmtPrice(stop)} — click target`,
                  x0 + 6, Math.min(yE, yS) - 7, color);
              }
              break;
            }
            case "text":
              label(d.text || "Text", a.x + 6, a.y - 6, color);
              diamond(a, color, 3.5);
              break;
            case "callout":
              if (b) {
                seg(a, b, color, wdt);
                diamond(a, color, 4);
                label(d.text || "Callout", b.x + 6, b.y - 6, color);
              }
              break;
            case "pricelabel":
              diamond(a, color, 5);
              label(CH.fmtPrice(d.pts[0].p), a.x + 10, a.y + 4, color);
              break;
            case "arrow": {
              if (!b) break;
              seg(a, b, color, wdt);
              const ang = Math.atan2(b.y - a.y, b.x - a.x), hl = 11;
              [2.65, -2.65].forEach(off => seg(b,
                { x: b.x + hl * Math.cos(ang + off), y: b.y + hl * Math.sin(ang + off) }, color, wdt));
              break;
            }
            case "marker":
              diamond(a, color, 6);
              label(dtstr(d.pts[0].t) + " · " + CH.fmtPrice(d.pts[0].p), a.x + 10, a.y - 7, color);
              break;
          }
          ctx2.lineWidth = 1;
        }
        ctx2.save();
        ctx2.beginPath(); ctx2.rect(plot.x, plot.y, plot.w, plot.h); ctx2.clip();
        if (S.showDrawings) drawList().forEach(d => renderOne(d, false));
        if (draft) {
          const preview = { ...draft, pts: draft.pts.slice() };
          if (draft.awaiting && hoverPt) preview.pts.push({ t: hoverPt.t, p: hoverPt.p });
          renderOne(preview, true);
        }
        /* selection handles */
        if (S.showDrawings && S.selectedId) {
          const sel = drawList().find(d => d.id === S.selectedId);
          if (sel) {
            const anchors = (sel.type === "brush" || sel.type === "highlighter")
              ? [sel.pts[0], sel.pts[sel.pts.length - 1]] : sel.pts;
            anchors.forEach(q => {
              const q2 = pxOf(q, geom);
              ctx2.fillStyle = "#0b0f17"; ctx2.strokeStyle = sel.color || "#f5b544";
              ctx2.lineWidth = 1.6;
              ctx2.fillRect(q2.x - 4, q2.y - 4, 8, 8);
              ctx2.strokeRect(q2.x - 4, q2.y - 4, 8, 8);
            });
          }
        }
        ctx2.restore();
        /* alert lines */
        (alertsAll[S.symbol] || []).forEach(al => {
          if (al.hit) return;
          const yy = geom.y(al.price);
          ctx2.strokeStyle = C.accent; ctx2.setLineDash([6, 4]);
          ctx2.beginPath(); ctx2.moveTo(plot.x, yy); ctx2.lineTo(plot.x + plot.w, yy); ctx2.stroke();
          ctx2.setLineDash([]);
          ctx2.fillStyle = C.accent; ctx2.font = "600 10.5px 'JetBrains Mono', monospace"; ctx2.textAlign = "left";
          ctx2.fillText("🔔 " + CH.fmtPrice(al.price), plot.x + 6, yy - 4);
        });
      }

      function hitDrawing(d, mx, my, geom) {
        const tol = 8, pts = d.pts.map(q => pxOf(q, geom));
        const nearSeg = (p1, p2) => DR.distToSegment(mx, my, p1.x, p1.y, p2.x, p2.y) <= tol;
        const nearPt = q => Math.hypot(mx - q.x, my - q.y) <= tol + 3;
        const inBox = (p1, p2) => mx >= Math.min(p1.x, p2.x) - 2 && mx <= Math.max(p1.x, p2.x) + 2 &&
                                   my >= Math.min(p1.y, p2.y) - 2 && my <= Math.max(p1.y, p2.y) + 2;
        switch (d.type) {
          case "hline": return Math.abs(my - pts[0].y) <= tol;
          case "hray": return Math.abs(my - pts[0].y) <= tol && mx >= pts[0].x - tol;
          case "vline": return Math.abs(mx - pts[0].x) <= tol;
          case "cross": return Math.abs(my - pts[0].y) <= tol || Math.abs(mx - pts[0].x) <= tol;
          case "trendline": case "infoline": case "arrow": return nearSeg(pts[0], pts[1]);
          case "ray": case "extended": {
            const cl = DR.clipLine(pts[0], pts[1], geom.plot, d.type === "ray" ? "ray" : "line");
            return !!cl && nearSeg(cl[0], cl[1]);
          }
          case "rect": case "gannbox": case "measure": return inBox(pts[0], pts[1]);
          case "ellipse": {
            const cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
            const rx = Math.max(4, Math.abs(pts[1].x - pts[0].x) / 2);
            const ry = Math.max(4, Math.abs(pts[1].y - pts[0].y) / 2);
            return ((mx - cx) / rx) ** 2 + ((my - cy) / ry) ** 2 <= 1.15;
          }
          case "triangle": {
            const [p1, p2, p3] = pts;
            const s = (x1, y1, x2, y2) => (mx - x2) * (y1 - y2) - (x1 - x2) * (my - y2);
            const d1 = s(p1.x, p1.y, p2.x, p2.y), d2 = s(p2.x, p2.y, p3.x, p3.y), d3 = s(p3.x, p3.y, p1.x, p1.y);
            const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
            return !(neg && pos);
          }
          case "channel": {
            const ch = DR.channelLines(d.pts[0], d.pts[1], d.pts[2]);
            return [ch.edge1, ch.edge2, ch.mid].some(e =>
              nearSeg(pxOf(e[0], geom), pxOf(e[1], geom)));
          }
          case "pitchfork": {
            const pf = DR.pitchforkLines(d.pts[0], d.pts[1], d.pts[2]);
            return [pf.median, pf.tineB, pf.tineC].some(e =>
              nearSeg(pxOf(e[0], geom), pxOf(e[1], geom)));
          }
          case "regression": {
            const reg = DR.regressionChannel(geom.candles, d.pts[0].t, d.pts[1].t);
            if (!reg) return inBox(pts[0], pts[1]);
            return nearSeg({ x: timeToX(reg.from, geom), y: geom.y(reg.at(reg.from)) },
                           { x: timeToX(reg.to, geom), y: geom.y(reg.at(reg.to)) }) ||
                   Math.abs(my - geom.y(reg.at(xToTime(mx, geom)))) <=
                     Math.abs(geom.y(reg.at(reg.from) + reg.sigma) - geom.y(reg.at(reg.from))) + tol &&
                   mx >= timeToX(reg.from, geom) - tol && mx <= timeToX(reg.to, geom) + tol;
          }
          case "arc": {
            const circ = DR.circumcircle(pts[0], pts[1], pts[2]);
            if (!circ) return nearSeg(pts[0], pts[1]) || nearSeg(pts[1], pts[2]);
            return Math.abs(Math.hypot(mx - circ.cx, my - circ.cy) - circ.r) <= tol &&
                   inBox({ x: Math.min(...pts.map(q => q.x)) - tol, y: Math.min(...pts.map(q => q.y)) - tol },
                         { x: Math.max(...pts.map(q => q.x)) + tol, y: Math.max(...pts.map(q => q.y)) + tol });
          }
          case "curve": {
            let prev = pts[0];
            for (let i = 1; i <= 16; i++) {
              const q = DR.bezierPoint(pts[0], pts[1], pts[2], i / 16);
              if (nearSeg(prev, q)) return true;
              prev = q;
            }
            return false;
          }
          case "path": case "brush": case "highlighter":
            return pts.some((q, i) => i > 0 && nearSeg(pts[i - 1], q)) || nearPt(pts[0]);
          case "fib":
            return DR.fibRetracement(d.pts[0], d.pts[1])
              .some(l => Math.abs(my - geom.y(l.p)) <= tol);
          case "fibext":
            return mx >= pts[2].x - tol && DR.fibExtension(d.pts[0], d.pts[1], d.pts[2])
              .some(l => Math.abs(my - geom.y(l.p)) <= tol);
          case "fibtime":
            return DR.fibTimeZones(d.pts[0], d.pts[1])
              .some(z => Math.abs(mx - timeToX(z.t, geom)) <= tol);
          case "fibfan":
            return DR.fibFan(d.pts[0], d.pts[1]).some(f => {
              const cl = DR.clipLine(pts[0], pxOf(f.through, geom), geom.plot, "ray");
              return !!cl && nearSeg(cl[0], cl[1]);
            });
          case "fibarcs": {
            const r = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const dist = Math.hypot(mx - pts[0].x, my - pts[0].y);
            return [0.382, 0.5, 0.618, 0.786, 1].some(k => Math.abs(dist - r * k) <= tol);
          }
          case "gannfan": {
            const vx = pts[1].x - pts[0].x, vy = pts[1].y - pts[0].y;
            return DR.GANN_RATIOS.some(([tu, pu]) => {
              const cl = DR.clipLine(pts[0], { x: pts[0].x + vx * tu, y: pts[0].y + vy * pu }, geom.plot, "ray");
              return !!cl && nearSeg(cl[0], cl[1]);
            });
          }
          case "daterange":
            return mx >= Math.min(pts[0].x, pts[1].x) - 2 && mx <= Math.max(pts[0].x, pts[1].x) + 2;
          case "pricerange":
            return my >= Math.min(pts[0].y, pts[1].y) - 2 && my <= Math.max(pts[0].y, pts[1].y) + 2;
          case "longpos": case "shortpos": {
            const ys = pts.map(q => q.y);
            return mx >= Math.min(...pts.map(q => q.x)) - 2 &&
                   my >= Math.min(...ys) - 2 && my <= Math.max(...ys) + 2;
          }
          case "text": case "pricelabel": case "marker": return nearPt(pts[0]);
          case "callout": return nearSeg(pts[0], pts[1]) || nearPt(pts[1]);
          default: return pts.some(nearPt);
        }
      }
      const topmostAt = (mx, my) => {
        const list = drawList();
        for (let i = list.length - 1; i >= 0; i--)
          if (hitDrawing(list[i], mx, my, mainGeom)) return list[i];
        return null;
      };

      function finishDraft() {
        if (!draft) return;
        const d = draft; draft = null;
        if (d.type === "callout") { pendingText = d; refreshDrawbar(true); return; }
        addDrawing(d);
      }
      function wireDrawing(cv) {
        const toPoint = e => {
          if (!mainGeom) return null;
          const rect = cv.getBoundingClientRect();
          const mx = e.clientX - rect.left, my = e.clientY - rect.top;
          const p = mainGeom.lo + (mainGeom.plot.y + mainGeom.plot.h - my) /
            mainGeom.plot.h * mainGeom.step * mainGeom.rows;
          return { t: xToTime(mx, mainGeom), p, mx, my };
        };
        cv.tabIndex = 0;
        cv.setAttribute("aria-label", "Footprint chart. Drawing tools are in the toolbar above; Delete removes the selected drawing, Ctrl+Z undoes.");
        cv.onkeydown = e => {
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
            e.preventDefault(); restoreHistory(e.shiftKey ? history.redo() : history.undo());
          } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
            e.preventDefault(); restoreHistory(history.redo());
          } else if ((e.key === "Delete" || e.key === "Backspace") && S.selectedId) {
            e.preventDefault(); deleteSelected();
          } else if (e.key === "Escape") {
            draft = null; pendingText = null; S.selectedId = null;
            redrawMain(); refreshDrawbar();
          } else if (e.key === "Enter" && draft && draft.type === "path") {
            if (draft.pts.length >= 2) finishDraft(); else draft = null;
            redrawMain();
          }
        };
        cv.onpointerdown = e => {
          if (!mainGeom) return;
          const pt = toPoint(e);
          if (!pt || !(pt.p > 0)) return;
          cv.focus({ preventScroll: true });
          if (S.tool === "cursor") {
            const sel = drawList().find(d => d.id === S.selectedId);
            if (sel && S.showDrawings) {
              const ai = sel.pts.findIndex(q => {
                const q2 = pxOf(q, mainGeom);
                return Math.hypot(pt.mx - q2.x, pt.my - q2.y) <= 10;
              });
              if (ai >= 0 && sel.type !== "brush" && sel.type !== "highlighter") {
                dragState = { kind: "anchor", idx: ai, id: sel.id };
                cv.setPointerCapture(e.pointerId);
                return;
              }
            }
            const hit = S.showDrawings ? topmostAt(pt.mx, pt.my) : null;
            S.selectedId = hit ? hit.id : null;
            if (hit) {
              dragState = { kind: "move", id: hit.id, start: pt,
                            orig: JSON.parse(JSON.stringify(hit.pts)) };
              cv.setPointerCapture(e.pointerId);
            }
            redrawMain(); renderSideLists(); refreshDrawbar();
            return;
          }
          if (S.tool === "alert") {
            (alertsAll[S.symbol] = alertsAll[S.symbol] || [])
              .push({ price: pt.p, hit: false, created: Date.now() });
            fpStore.save("fft_alerts_v4", alertsAll); askNotify(); redrawMain(); renderSideLists();
            return;
          }
          if (S.tool === "erase") {
            const hit = topmostAt(pt.mx, pt.my);
            if (hit) {
              const list = drawList();
              list.splice(list.indexOf(hit), 1);
              if (S.selectedId === hit.id) S.selectedId = null;
              commitDrawings();
            }
            return;
          }
          const tool = DR.TOOL_BY_ID[S.tool];
          if (!tool) return;
          S.showDrawings = true;
          if (tool.pts === 1) {
            if (tool.id === "text") { pendingText = { type: "text", pts: [{ t: pt.t, p: pt.p }] }; refreshDrawbar(true); }
            else addDrawing({ type: tool.id, pts: [{ t: pt.t, p: pt.p }] });
            return;
          }
          if (tool.pts === "free") {
            draft = { type: tool.id, pts: [{ t: pt.t, p: pt.p }], px: [{ x: pt.mx, y: pt.my }] };
            dragState = { kind: "free" };
            cv.setPointerCapture(e.pointerId);
            return;
          }
          if (tool.pts === "multi") {
            if (!draft || draft.type !== "path") draft = { type: "path", pts: [], awaiting: true };
            const last = draft.pts[draft.pts.length - 1];
            if (!last || Math.abs(last.t - pt.t) > 1 || Math.abs(last.p - pt.p) > 1e-12)
              draft.pts.push({ t: pt.t, p: pt.p });
            redrawMain();
            return;
          }
          /* 2- and 3-point tools: drag, or click-click(-click) */
          if (draft && draft.awaiting && draft.type === tool.id) {
            draft.pts.push({ t: pt.t, p: pt.p });
            if (draft.pts.length >= tool.pts) finishDraft();
            else redrawMain();
            return;
          }
          draft = { type: tool.id, pts: [{ t: pt.t, p: pt.p }, { t: pt.t, p: pt.p }] };
          dragState = { kind: "maybeDrag", startMx: pt.mx, startMy: pt.my, need: tool.pts };
          cv.setPointerCapture(e.pointerId);
        };
        cv.onpointermove = e => {
          if (!mainGeom) return;
          const pt = toPoint(e);
          if (!pt) return;
          hoverPt = pt;
          if (dragState && dragState.kind === "move") {
            const d = drawList().find(x => x.id === dragState.id);
            if (d) {
              const dt = pt.t - dragState.start.t, dp = pt.p - dragState.start.p;
              d.pts = dragState.orig.map(q => ({ t: q.t + dt, p: Math.max(q.p + dp, 1e-12) }));
              redrawMain();
            }
            return;
          }
          if (dragState && dragState.kind === "anchor") {
            const d = drawList().find(x => x.id === dragState.id);
            if (d && pt.p > 0) { d.pts[dragState.idx] = { t: pt.t, p: pt.p }; redrawMain(); }
            return;
          }
          if (dragState && dragState.kind === "free" && draft) {
            const lastPx = draft.px[draft.px.length - 1];
            if (Math.hypot(pt.mx - lastPx.x, pt.my - lastPx.y) >= 3 && pt.p > 0) {
              draft.pts.push({ t: pt.t, p: pt.p });
              draft.px.push({ x: pt.mx, y: pt.my });
              redrawMain();
            }
            return;
          }
          if (draft && !draft.awaiting && dragState && dragState.kind === "maybeDrag") {
            if (pt.p > 0) draft.pts[draft.pts.length - 1] = { t: pt.t, p: pt.p };
            redrawMain();
            return;
          }
          if (draft && draft.awaiting) redrawMain();
        };
        cv.onpointerup = e => {
          if (!dragState) return;
          const kind = dragState.kind;
          if (kind === "move" || kind === "anchor") {
            dragState = null;
            saveDrawings(); renderSideLists(); refreshDrawbar();
            return;
          }
          if (kind === "free") {
            dragState = null;
            if (draft && draft.pts.length >= 2) {
              const kept = DR.simplifyPath(draft.px, 1.5);
              const idx = kept.map(q => draft.px.indexOf(q));
              const pts = idx.map(i => draft.pts[i]).filter(Boolean);
              const type = draft.type; draft = null;
              addDrawing({ type, pts: pts.length >= 2 ? pts : kept.map(() => null).filter(Boolean) });
            } else draft = null;
            redrawMain();
            return;
          }
          if (kind === "maybeDrag" && draft) {
            const pt = toPoint(e);
            const moved = pt ? Math.hypot(pt.mx - dragState.startMx, pt.my - dragState.startMy) : 0;
            const need = dragState.need;
            dragState = null;
            if (moved < 5) {
              /* click-click mode: keep first point, await the rest */
              draft.pts = [draft.pts[0]];
              draft.awaiting = true;
              redrawMain();
            } else if (need === 2) {
              finishDraft();
            } else {
              draft.pts = draft.pts.slice(0, 2);
              draft.awaiting = true;
              redrawMain();
            }
          }
        };
        cv.ondblclick = () => {
          if (draft && draft.type === "path") {
            /* the second click of the double-click added a near-duplicate */
            if (draft.pts.length >= 3) {
              const n = draft.pts.length;
              const dT = Math.abs(draft.pts[n - 1].t - draft.pts[n - 2].t);
              if (dT < TF_MS[S.tf] * 0.05) draft.pts.pop();
            }
            if (draft.pts.length >= 2) finishDraft(); else draft = null;
            redrawMain();
          }
        };
        cv.onpointerleave = () => { hoverPt = null; if (draft && draft.awaiting) redrawMain(); };
      }
      function redrawMain() {
        const cv = out.querySelector("#fp-main");
        if (cv && mainData) mainGeom = drawFootprint(cv, mainData,
          { mode: S.mode, rowsTarget: S.rowsTarget, height: 560, onDraw: drawDrawings }, {});
      }
      function renderSideLists() {
        const dEl = out.querySelector("#fp-drawings");
        const aEl = out.querySelector("#fp-alerts");
        if (dEl) {
          const list = drawList();
          dEl.innerHTML = list.length ? `<div style="max-height:300px;overflow:auto">` +
            list.map((d, i) => {
              const tool = DR.TOOL_BY_ID[d.type];
              const summary = d.text ? esc(d.text)
                : d.pts.length > 3 ? d.pts.length + " points"
                : d.pts.map(p => fmt(p.p)).join(" → ");
              return `<p class="small" style="margin:4px 0;${d.id === S.selectedId ? "outline:1px solid var(--amber,#f5b544);border-radius:6px;padding:2px 6px" : ""}">
               <button class="btn small ghost" data-sel-draw="${i}" style="padding:1px 8px" title="Select on chart">${esc(tool ? tool.label : d.type)}</button>
               ${summary}
               <button class="btn small ghost" data-del-draw="${i}" style="padding:1px 8px" title="Delete">✕</button></p>`;
            }).join("") + `</div>`
            : note("No drawings yet — pick a tool above and draw on the chart. 36 tools: lines, shapes, fib/Gann, measure, annotate.");
          dEl.querySelectorAll("[data-del-draw]").forEach(b => b.onclick = () => {
            const removed = drawList().splice(+b.dataset.delDraw, 1)[0];
            if (removed && S.selectedId === removed.id) S.selectedId = null;
            commitDrawings();
          });
          dEl.querySelectorAll("[data-sel-draw]").forEach(b => b.onclick = () => {
            const d = drawList()[+b.dataset.selDraw];
            S.selectedId = d ? d.id : null;
            if (S.tool !== "cursor") setTool("cursor"); else { redrawMain(); refreshDrawbar(); }
            renderSideLists();
          });
        }
        if (aEl) {
          const list = alertsAll[S.symbol] || [];
          aEl.innerHTML = list.length ? list.map((a, i) =>
            `<p class="small">🔔 ${fmt(a.price)} ${a.hit ? `<span class="tag">triggered</span>` : ""}
             <button class="btn small ghost" data-del-alert="${i}" style="padding:1px 8px">✕</button></p>`).join("")
            : note("No price alerts. Use the 🔔 Alert tool and click a price, or add one below.");
          aEl.querySelectorAll("[data-del-alert]").forEach(b => b.onclick = () => {
            alertsAll[S.symbol].splice(+b.dataset.delAlert, 1);
            fpStore.save("fft_alerts_v4", alertsAll); redrawMain(); renderSideLists();
          });
        }
      }
      /* ---------- drawing toolbar ---------- */
      const toolBtn = (id, labelText, title) =>
        `<button type="button" class="btn small ${S.tool === id ? "" : "ghost"}" data-draw-tool="${id}"
          aria-pressed="${S.tool === id}" title="${esc(title || labelText)}"
          style="padding:5px 9px;font-size:12px;min-height:34px">${esc(labelText)}</button>`;
      function drawbarHtml() {
        const groupTools = DR.TOOLS.filter(t => t.group === S.drawGroup);
        const active = DR.TOOL_BY_ID[S.tool];
        const hint = S.tool === "cursor"
          ? "Click a drawing to select · drag to move · drag a square handle to edit a point · Delete removes · Ctrl+Z undoes"
          : S.tool === "alert" ? "Click a price to set an alert"
          : S.tool === "erase" ? "Click a drawing to erase it"
          : active ? active.label + ": " + active.hint + " · Esc cancels" : "";
        return `<div id="fp-drawbar" style="border:1px solid var(--line2,#2a303c);border-radius:12px;padding:8px 10px;margin-bottom:10px">
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
            ${ctlLabel("Draw")}
            ${toolBtn("cursor", "Cursor", "Select / move drawings")}
            ${DR.GROUPS.map(g => `<button type="button" class="btn small ${S.drawGroup === g ? "" : "ghost"}"
              data-draw-group="${esc(g)}" aria-pressed="${S.drawGroup === g}"
              style="padding:5px 9px;font-size:12px;min-height:34px">${esc(g)}</button>`).join("")}
            <span style="flex:1"></span>
            ${toolBtn("alert", "🔔 Alert")}
            ${toolBtn("erase", "Erase")}
            <button type="button" class="btn small ghost" id="fp-undo" ${history.canUndo() ? "" : "disabled"}
              style="padding:5px 9px;font-size:12px;min-height:34px" title="Undo (Ctrl+Z)">↶ Undo</button>
            <button type="button" class="btn small ghost" id="fp-redo" ${history.canRedo() ? "" : "disabled"}
              style="padding:5px 9px;font-size:12px;min-height:34px" title="Redo (Ctrl+Y)">↷ Redo</button>
            <button type="button" class="btn small ghost" id="fp-del-sel" ${S.selectedId ? "" : "disabled"}
              style="padding:5px 9px;font-size:12px;min-height:34px">Delete selected</button>
            <button type="button" class="btn small ghost" id="fp-clear-draw"
              style="padding:5px 9px;font-size:12px;min-height:34px">Clear</button>
            <button type="button" class="btn small ghost" id="fp-hide-draw" aria-pressed="${!S.showDrawings}"
              style="padding:5px 9px;font-size:12px;min-height:34px">${S.showDrawings ? "Hide" : "Show"}</button>
          </div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:6px">
            ${groupTools.map(t => toolBtn(t.id, t.label, t.label + " — " + t.hint)).join("")}
            <span style="flex:1"></span>
            ${DR.COLORS.map(c => `<button type="button" data-draw-color="${c}" aria-label="Drawing colour ${c}"
              aria-pressed="${S.drawColor === c}" title="Colour for new / selected drawing"
              style="width:22px;height:22px;border-radius:50%;background:${c};cursor:pointer;
              border:2px solid ${S.drawColor === c ? "#fff" : "rgba(255,255,255,.25)"}"></button>`).join("")}
            ${[[1.2, "S"], [1.6, "M"], [2.6, "L"]].map(([v, l]) =>
              `<button type="button" class="btn small ${S.drawWidth === v ? "" : "ghost"}" data-draw-width="${v}"
                aria-pressed="${S.drawWidth === v}" title="Line width"
                style="padding:5px 8px;font-size:12px;min-height:34px">${l}</button>`).join("")}
          </div>
          <p class="small muted" style="margin:6px 0 0">${esc(hint)} ·
            ${DR.TOOLS.length} drawing tools · ${drawList().length} on ${esc(S.symbol)} · saved per symbol on this device</p>
          ${pendingText ? `<div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap">
            <input type="text" id="fp-draw-text" maxlength="120" placeholder="Label text…"
              style="flex:1;min-width:160px" aria-label="Drawing label text">
            <button type="button" class="btn small" id="fp-draw-text-add" style="padding:5px 12px">Add label</button>
            <button type="button" class="btn small ghost" id="fp-draw-text-cancel" style="padding:5px 12px">Cancel</button>
          </div>` : ""}
        </div>`;
      }
      function setTool(id) {
        S.tool = id;
        draft = null; pendingText = null;
        const tool = DR.TOOL_BY_ID[id];
        if (tool) S.drawGroup = tool.group;
        const cv = out.querySelector("#fp-main");
        if (cv) {
          cv.style.cursor = id === "cursor" ? "default" : "crosshair";
          cv.style.touchAction = id === "cursor" ? "auto" : "none";
        }
        refreshDrawbar();
      }
      function refreshDrawbar(focusText) {
        const bar = out.querySelector("#fp-drawbar");
        if (!bar) return;
        const prevText = (out.querySelector("#fp-draw-text") || {}).value;
        bar.outerHTML = drawbarHtml();
        wireDrawbar();
        const input = out.querySelector("#fp-draw-text");
        if (input) {
          if (prevText) input.value = prevText;
          if (focusText) input.focus();
        }
        const cv = out.querySelector("#fp-main");
        if (cv) {
          cv.style.cursor = S.tool === "cursor" ? "default" : "crosshair";
          cv.style.touchAction = S.tool === "cursor" ? "auto" : "none";
        }
      }
      function wireDrawbar() {
        const bar = out.querySelector("#fp-drawbar");
        if (!bar) return;
        bar.querySelectorAll("[data-draw-tool]").forEach(b =>
          b.onclick = () => setTool(b.dataset.drawTool));
        bar.querySelectorAll("[data-draw-group]").forEach(b =>
          b.onclick = () => { S.drawGroup = b.dataset.drawGroup; refreshDrawbar(); });
        bar.querySelectorAll("[data-draw-color]").forEach(b =>
          b.onclick = () => {
            S.drawColor = b.dataset.drawColor;
            const sel = drawList().find(d => d.id === S.selectedId);
            if (sel) { sel.color = S.drawColor; saveDrawings(); redrawMain(); }
            refreshDrawbar();
          });
        bar.querySelectorAll("[data-draw-width]").forEach(b =>
          b.onclick = () => {
            S.drawWidth = +b.dataset.drawWidth;
            const sel = drawList().find(d => d.id === S.selectedId);
            if (sel) { sel.width = S.drawWidth; saveDrawings(); redrawMain(); }
            refreshDrawbar();
          });
        const on = (id, fn) => { const n = bar.querySelector(id); if (n) n.onclick = fn; };
        on("#fp-undo", () => restoreHistory(history.undo()));
        on("#fp-redo", () => restoreHistory(history.redo()));
        on("#fp-del-sel", deleteSelected);
        on("#fp-clear-draw", () => {
          if (!drawList().length) return;
          drawingsAll[S.symbol] = []; S.selectedId = null; draft = null;
          commitDrawings(); /* undoable via history */
        });
        on("#fp-hide-draw", () => { S.showDrawings = !S.showDrawings; redrawMain(); refreshDrawbar(); });
        const addText = () => {
          const input = out.querySelector("#fp-draw-text");
          const text = input ? input.value.trim() : "";
          if (pendingText && text) addDrawing({ ...pendingText, text });
          pendingText = null;
          refreshDrawbar();
        };
        on("#fp-draw-text-add", addText);
        on("#fp-draw-text-cancel", () => { pendingText = null; refreshDrawbar(); });
        const input = bar.querySelector("#fp-draw-text");
        if (input) input.onkeydown = e => {
          if (e.key === "Enter") addText();
          if (e.key === "Escape") { pendingText = null; refreshDrawbar(); }
        };
      }
      async function update(refetch) {
        if (refetch === undefined) refetch = true;
        setLoading(out, `Building footprint…`);
        const panes = S.panes.slice(0, S.layout);
        const datas = await Promise.all(panes.map(p =>
          footprintData(p.symbol, p.tf, S.market, maxCandlesFor(p.tf))));
        const [tick, sess, meta, oiInfo, agg] = await Promise.all([
          ticker(S.symbol, S.market), sessionProfiles(S.symbol, S.market, "D", 3),
          futuresMeta(), openInterestInfo(S.symbol), aggregatedBook(S.symbol)
        ]);
        const oi = oiInfo.value;
        if (!alive()) return;
        mainData = { ...datas[0], tf: S.tf };
        const price = pickPrice(tick && tick.lastPrice,
          mainData.candles.length ? mainData.candles[mainData.candles.length - 1].close : null);
        const fund = meta.find(m => m.symbol === S.symbol);
        if (S.oiStart === null && oi !== null) S.oiStart = oi;
        const paneHtml = panes.map((p, i) => `
          <div class="chart-wrap" style="min-width:0">
            <div class="chart-title" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <h3>${esc(p.symbol)} · ${esc(p.tf)} footprint (${esc(S.mode === "bidask" ? "bid × ask" : S.mode)})</h3>
              ${i > 0 ? `<input type="text" data-pane-sym="${i}" value="${esc(p.symbol)}" style="width:110px;text-transform:uppercase">
                ${selectHtml("fp-pane-tf-" + i, FP_TFS, p.tf)}` : ""}
            </div>
            <canvas class="chart" id="${i === 0 ? "fp-main" : "fp-pane-" + i}" style="cursor:${S.tool === "cursor" ? "default" : "crosshair"}"></canvas>
          </div>`).join("");
        out.innerHTML = demoNote(mainData, tick, meta, oiInfo, agg) + `
        <div class="kpis">
          ${kpi("Price", fmt(price), pct(tick && tick.priceChangePercent) + " 24H" + (tick && tick.stale ? " · stale ticker" : ""))}
          ${kpi("Funding (perp)", fmtFunding(fund), fundingSub(fund))}
          ${kpi("Open interest (perp)", oi === null ? "—" : usd(oi * price),
            (oi !== null && S.oiStart ? "Δ since open " + pct((oi / S.oiStart - 1) * 100) : "") +
            (oiInfo.demo ? " · simulated" : ""))}
          ${kpi("Premium (mark vs index)", fund && fund.markPrice && fund.indexPrice
            ? pct((+fund.markPrice / +fund.indexPrice - 1) * 100, 3) : "—",
            fund && fund.markPrice && fund.indexPrice ? "" : "unavailable on this venue")}
          ${kpi("Tape coverage", mainData.candles.length ? "see chart" : "—",
            mainData.trades.length.toLocaleString() + " trades · " +
            (mainData.source === "demo" ? "simulated tape"
              : mainData.complete ? "complete tape (" + esc(mainData.source || "") + ")"
              : mainData.capped ? "capped — newest trades kept, older candles may be partial"
              : "partial tape (recent-trades fallback)") +
            " · candles with ≥1 trade ≠ fully covered")}
        </div>
        <div style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">
          <div style="flex:1 1 640px;min-width:320px">
            ${drawbarHtml()}
            <div style="display:grid;grid-template-columns:${S.layout > 1 ? "1fr 1fr" : "1fr"};gap:14px">${paneHtml}</div>
            <p class="small muted" style="margin-top:8px">Green = aggressive buying, purple = aggressive selling. Amber box = candle POC.
              Boxed cells = diagonal imbalance ≥3×; <b>SI</b> = stacked imbalance (≥3 in a row), line extends until price revisits.
              36 drawing tools and alerts persist per symbol on this device; drawings are drawn on the main (first) pane.</p>
            <div class="cols" style="margin-top:14px">
              <div>
                <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
                  <h3 style="margin:0">Aggregated CVD (session)</h3>
                  <label class="small"><input type="checkbox" id="fp-cvd-spot" ${S.cvdSpot ? "checked" : ""}> Spot</label>
                  <label class="small"><input type="checkbox" id="fp-cvd-fut" ${S.cvdFut ? "checked" : ""}> Futures</label>
                </div>
                ${chartWrap("", "fp-cvd", "small")}
                ${chartWrap("Bar delta (" + esc(S.tf) + ")", "fp-delta", "small")}
              </div>
              <div>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                  <h3 style="margin:0">Liquidity heatmap (spot book) — recorded on this device</h3>
                  <button class="btn small ghost" id="fp-heat-clear" style="padding:3px 10px;font-size:12px">Clear archive</button>
                </div>
                <p class="small muted" id="fp-heat-meta">Recording aggregated spot depth snapshots every ~3s; archive survives reload. Earlier depth is not published by exchanges.</p>
                <div class="chart-wrap"><canvas class="chart" id="fp-heat"></canvas></div>
              </div>
            </div>
          </div>
          <div style="flex:0 1 310px;min-width:260px">
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
              <h3 style="margin:0">Profile</h3>
              ${segHtml("fp-profile-mode", [["session", "VPSV session"], ["visible", "Visible range"]], S.profileMode)}
            </div>
            ${chartWrap("", "fp-profile", "small")}
            <h3 style="margin:16px 0 8px">DOM — aggregated spot ladder</h3>
            <div id="fp-dom"></div>
            <h3 style="margin:16px 0 8px">Price alerts</h3>
            <div id="fp-alerts"></div>
            <div style="display:flex;gap:6px;margin-top:8px">
              <input type="number" id="fp-alert-price" placeholder="Alert price" style="flex:1;min-width:0">
              <button class="btn small" id="fp-alert-add">Add</button>
            </div>
            <h3 style="margin:16px 0 8px">Drawings (${esc(S.symbol)})</h3>
            <div id="fp-drawings"></div>
          </div>
        </div>`;
        wireDrawbar();
        wireSeg(out, "fp-profile-mode", v => { S.profileMode = v; update(false); });
        out.querySelector("#fp-heat-clear").onclick = () => {
          try { localStorage.removeItem(heatKey(S.symbol)); } catch (e) {}
          S.heatSnaps = []; S.heatStart = Date.now(); S.heatArchivedAt = 0;
          drawHeat();
        };
        out.querySelector("#fp-cvd-spot").onchange = e => { S.cvdSpot = e.target.checked; drawCvd(); };
        out.querySelector("#fp-cvd-fut").onchange = e => { S.cvdFut = e.target.checked; drawCvd(); };
        out.querySelector("#fp-alert-add").onclick = async () => {
          const v = +out.querySelector("#fp-alert-price").value;
          if (!(v > 0)) return;
          (alertsAll[S.symbol] = alertsAll[S.symbol] || []).push({ price: v, hit: false, created: Date.now() });
          fpStore.save("fft_alerts_v4", alertsAll); await askNotify(); redrawMain(); renderSideLists();
        };
        panes.forEach((p, i) => {
          if (i === 0) return;
          const inp = out.querySelector(`[data-pane-sym="${i}"]`);
          const sel = out.querySelector("#fp-pane-tf-" + i);
          if (inp) inp.onchange = () => {
            let v = inp.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
            if (v && !v.endsWith("USDT")) v += "USDT";
            if (v) { S.panes[i].symbol = v; update(); }
          };
          if (sel) sel.onchange = () => { S.panes[i].tf = sel.value; update(); };
        });
        /* draw panes */
        datas.forEach((d, i) => {
          const cv = out.querySelector(i === 0 ? "#fp-main" : "#fp-pane-" + i);
          if (!cv) return;
          const geom = drawFootprint(cv, { ...d, tf: panes[i].tf },
            { mode: S.mode, rowsTarget: S.rowsTarget, height: S.layout > 1 ? 440 : 560,
              onDraw: i === 0 ? drawDrawings : null }, {});
          if (i === 0) {
            mainGeom = geom;
            wireDrawing(cv);
            const cov = out.querySelector(".kpis .kpi:nth-child(5) b");
            if (cov && geom) cov.textContent = geom.covered + " / " + d.candles.length + " candles";
            CH.attachHover(cv, (mx, my) => {
              if (mx < 0 || S.tool !== "cursor" || !mainGeom) return null;
              const ci = CH.nearestIndex(mx, mainGeom.plot, mainGeom.candles.length);
              const ri = Math.floor((mainGeom.plot.y + mainGeom.plot.h - my) / mainGeom.rowH);
              if (ri < 0 || ri >= mainGeom.rows) return null;
              const cell = mainGeom.grid[ci][ri];
              const p = mainGeom.lo + mainGeom.step * (ri + 0.5);
              return `<b>${CH.fmtPrice(p)}</b> · ${tstr(mainGeom.candles[ci].time)}<br>` +
                `<span class="pos">Buy ${usd(cell.buy)}</span> · <span style="color:${PURPLE}">Sell ${usd(cell.sell)}</span>` +
                `<br>Delta ${usd(cell.buy - cell.sell)} · Vol ${usd(cell.buy + cell.sell)}`;
            });
          }
          CH.onResize(cv, () => { if (document.body.contains(cv)) update(false); });
        });
        /* profile sidebar */
        const profCv = out.querySelector("#fp-profile");
        if (profCv) {
          const prof = S.profileMode === "visible"
            ? ind.volumeProfile(mainData.candles, 40)
            : (sess.sessions[0] ? sess.sessions[0].vp : ind.volumeProfile(mainData.candles, 40));
          CH.drawProfile(profCv, prof, { height: 300, price,
            naked: sess.sessions.filter(s => s.naked).map(s => s.vp.poc) });
        }
        /* DOM mini ladder */
        const domEl = out.querySelector("#fp-dom");
        if (domEl) {
          const asks = agg.asks.slice(0, 9), bids = agg.bids.slice(0, 9);
          let ca = 0, cb = 0;
          const maxC = Math.max(asks.reduce((a, x) => a + x[1], 0), bids.reduce((a, x) => a + x[1], 0), 0.0001);
          const row = (lvl, side, cum) => `<tr class="ladder"><td style="color:${side === "bid" ? GREEN : PURPLE}">${fmt(lvl[0])}</td>
            <td>${fmt(lvl[1], 3)}</td><td style="width:38%"><div class="depthbar" style="width:${Math.max(3, cum / maxC * 100)}%;background:${side === "bid" ? GREEN : PURPLE}"></div></td></tr>`;
          domEl.innerHTML = table(["Price", "Size", "Cumulative"],
            asks.slice().reverse().map(l => row(l, "ask", ca += l[1])).reverse().slice().reverse()
              .concat([`<tr><td colspan="3" style="text-align:center;color:${AMBER}"><b>${fmt(price)}</b></td></tr>`])
              .concat(bids.map(l => row(l, "bid", cb += l[1])))) +
            note(agg.fallback ? "Single-venue spot fallback book (aggregated spot venues unreachable)."
              : (agg.venues || []).filter(v => v.ok && !v.excluded).length +
                " spot venues merged" +
                ((agg.staleVenues || []).length ? " · stale: " + agg.staleVenues.join(", ") : "") +
                (agg.crossed ? " · crossed tops" : agg.locked ? " · locked" : "") +
                ". Imbalance/balance: " + (agg.imbalanceScope || "displayed bins only") + ".");
        }
        renderSideLists();
        async function drawCvd() {
          const cv = out.querySelector("#fp-cvd");
          if (!cv) return;
          const anchor = anchorStart("D");
          const series = [];
          const mk = async (market, color, label) => {
            const k = await K(S.symbol, "15m", 160, market);
            let acc = 0, unknown = false;
            const data = k.map(c => {
              if (c.time < anchor) return null;
              if (!fin(c.takerBuy)) unknown = true;
              if (unknown) return null;
              acc += (2 * c.takerBuy - c.volume) * c.close;
              return acc;
            });
            series.push({ data, color, label, times: k.map(c => c.time) });
          };
          if (S.cvdSpot) await mk("spot", "#16c784", "Spot CVD $");
          if (S.cvdFut) await mk("futures", "#a855f7", "Futures CVD $");
          if (!alive() || !document.body.contains(cv)) return;
          const times = series.length ? series[0].times : null;
          drawLines(cv, series.length ? series : [{ data: [0], color: "#64769a", label: "CVD off" }],
            { height: 190, zero: true, times, yFmt: v => "$" + CH.fmtCompact(v) });
          const dCv = out.querySelector("#fp-delta");
          if (dCv && mainData.candles.length) {
            const st = ind.barStats(mainData.candles);
            drawLines(dCv, [{ data: st.map(s => s.delta), label: "Delta",
              type: "bar", color: v => v >= 0 ? "#16c784" : "#a855f7" }],
              { height: 150, zero: true, times: mainData.candles.map(c => c.time),
                yFmt: v => CH.fmtCompact(v) });
          }
        }
        drawCvd();
        drawHeat();
      }
      /* ---------- liquidity heatmap archive (this device only) ----------
         Live ticks every ~3s; one snapshot per 12s is archived to
         localStorage per symbol (capped count/age/bytes, oldest pruned,
         other symbols evicted oldest-first over the total budget) so a
         reload shows real recorded history. Columns are spaced by real
         time: gaps where the tool was closed stay blank, never filled. */
      const heatKey = symbol => "fft_heat_v1_" + symbol;
      function loadHeat(symbol) {
        try { return DR.parseHeat(localStorage.getItem(heatKey(symbol)), symbol, Date.now()); }
        catch (e) { return []; }
      }
      function saveHeat() {
        const now = Date.now();
        const archived = DR.pruneHeat(S.heatSnaps, now);
        try {
          localStorage.setItem(heatKey(S.symbol), DR.serializeHeat(S.symbol, archived, now));
        } catch (e) {
          /* quota: keep the newest half and retry once */
          try {
            localStorage.setItem(heatKey(S.symbol),
              DR.serializeHeat(S.symbol, archived.slice(-Math.floor(DR.HEAT.maxSnaps / 2)), now));
          } catch (e2) { return; }
        }
        S.heatArchivedAt = now;
        /* enforce the total archive budget across symbols */
        try {
          const entries = [];
          for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (!key || key.indexOf("fft_heat_v1_") !== 0) continue;
            const raw = localStorage.getItem(key) || "";
            let lastT = 0;
            try {
              const parsed = JSON.parse(raw);
              const snaps = parsed && parsed.snaps;
              if (snaps && snaps.length) lastT = snaps[snaps.length - 1].t || 0;
            } catch (e) { lastT = 0; }
            entries.push({ key, bytes: raw.length, lastT });
          }
          DR.planHeatEviction(entries, DR.HEAT.totalBudgetBytes, heatKey(S.symbol))
            .forEach(key => { try { localStorage.removeItem(key); } catch (e) {} });
        } catch (e) { /* budget enforcement is best-effort */ }
      }
      function resetForSymbol() {
        S.selectedId = null; draft = null; pendingText = null;
        history.record(JSON.stringify(drawList()));
        S.heatSnaps = loadHeat(S.symbol);
        S.heatStart = S.heatSnaps.length ? S.heatSnaps[0].t : Date.now();
        S.heatArchivedAt = S.heatSnaps.length ? S.heatSnaps[S.heatSnaps.length - 1].t : 0;
      }
      function drawHeat() {
        const cv = out.querySelector("#fp-heat");
        if (!cv || !document.body.contains(cv)) return;
        const { ctx, w, h } = CH.setup(cv, 260);
        const C = CH.colors();
        ctx.fillStyle = "rgba(10,16,28,.6)"; ctx.fillRect(0, 0, w, h);
        const snaps = S.heatSnaps;
        const meta = out.querySelector("#fp-heat-meta");
        if (!snaps.length) {
          ctx.fillStyle = C.axis; ctx.font = "11px Inter, sans-serif";
          ctx.fillText("Recording… first depth snapshot incoming", 12, 24);
          if (meta) meta.textContent = "Recording aggregated spot depth every ~3s on this device; " +
            "the archive (12s cadence, ~2.5h, pruned after 72h) survives reload. " +
            "Earlier depth is not published by exchanges.";
          return;
        }
        const allP = snaps.flatMap(sn => sn.bids.concat(sn.asks).map(x => x[0]));
        const mn = Math.min.apply(null, allP), mx = Math.max.apply(null, allP);
        const maxQ = Math.max.apply(null, snaps.flatMap(sn => sn.bids.concat(sn.asks).map(x => x[1])).concat([0.0001]));
        const plotW = w - 76;
        const t0 = snaps[0].t, t1 = snaps[snaps.length - 1].t;
        const span = Math.max(t1 - t0, 1);
        const interval = snaps.length > 1 ? span / (snaps.length - 1) : DR.HEAT.archiveEveryMs;
        const colW = Math.max(2, Math.min(18, plotW * interval / span));
        const xOf = t => 6 + (t - t0) / span * Math.max(plotW - colW, 1);
        snaps.forEach(sn => {
          const x = xOf(sn.t);
          const paint = (levels, rgb) => levels.forEach(([p, q]) => {
            const yy = 8 + (h - 34) * (1 - (p - mn) / ((mx - mn) || 1));
            ctx.globalAlpha = Math.min(1, 0.10 + 0.9 * Math.log1p(q) / Math.log1p(maxQ));
            ctx.fillStyle = rgb;
            ctx.fillRect(x, yy - 2, colW, 4);
          });
          paint(sn.bids, "#16c784"); paint(sn.asks, "#a855f7");
          ctx.globalAlpha = 1;
          if (fin(sn.mid)) {
            const yy = 8 + (h - 34) * (1 - (sn.mid - mn) / ((mx - mn) || 1));
            ctx.fillStyle = "#e2e8f0"; ctx.fillRect(x, yy, colW, 1.4);
          }
        });
        ctx.fillStyle = C.axis; ctx.font = "10.5px 'JetBrains Mono', monospace"; ctx.textAlign = "left";
        ctx.fillText(CH.fmtPrice(mx), w - 68, 16);
        ctx.fillText(CH.fmtPrice((mx + mn) / 2), w - 68, h / 2);
        ctx.fillText(CH.fmtPrice(mn), w - 68, h - 26);
        ctx.fillText(dtstr(t0) + " ← recorded on this device → " + dtstr(t1) +
          "  (white = mid · green bids · purple asks · blank = not recorded)", 8, h - 6);
        if (meta) {
          const gaps = DR.heatGaps(snaps);
          const largest = gaps.reduce((a, g) => Math.max(a, g.ms), 0);
          meta.textContent = snaps.length + " spot depth snapshot(s) recorded on this device since " +
            dtstr(t0) + " (live ~3s, archive 12s cadence kept across reloads, pruned after 72h). " +
            (gaps.length
              ? gaps.length + " gap(s) over 1m shown blank — largest " + fmtDur(largest) +
                " (tool closed or symbol switched; never interpolated). "
              : "No gaps over 1m in this window. ") +
            "Earlier depth is not published by exchanges.";
        }
      }
      async function snapHeat() {
        const symbol = S.symbol;
        try {
          const agg = await aggregatedBook(symbol);
          if (symbol !== S.symbol || !agg.bids.length || !agg.asks.length) return;
          if (agg.demo || agg.source === "demo") return; /* never archive simulated depth as recorded */
          const snap = DR.compactSnap({ t: Date.now(), bids: agg.bids, asks: agg.asks,
            mid: (agg.bids[0][0] + agg.asks[0][0]) / 2 }, 28);
          if (!snap) return;
          const now = Date.now();
          S.heatSnaps = DR.thinHeat(
            DR.mergeHeat(S.heatSnaps, [snap], now, { maxSnaps: 1200, levels: 28, maxBytes: 2500000 }), now);
          if (!S.heatSnaps.length || S.heatStart > S.heatSnaps[0].t)
            S.heatStart = S.heatSnaps.length ? S.heatSnaps[0].t : now;
          if (now - S.heatArchivedAt >= DR.HEAT.archiveEveryMs) saveHeat();
          drawHeat();
        } catch (e) { /* keep recording */ }
      }
      async function checkAlerts() {
        const list = alertsAll[S.symbol] || [];
        if (!list.some(a => !a.hit)) return;
        const t = await ticker(S.symbol, S.market);
        if (!t || !fin(t.lastPrice)) return;
        let changed = false;
        list.forEach(a => {
          if (!a.hit && Math.abs(t.lastPrice / a.price - 1) < 0.0005) {
            a.hit = true; changed = true;
            notify("FFT price alert", S.symbol + " reached " + fmt(a.price));
          }
        });
        if (changed) { fpStore.save("fft_alerts_v4", alertsAll); redrawMain(); renderSideLists(); }
      }
      S.heatSnaps = loadHeat(S.symbol);
      S.heatStart = S.heatSnaps.length ? S.heatSnaps[0].t : Date.now();
      S.heatArchivedAt = S.heatSnaps.length ? S.heatSnaps[S.heatSnaps.length - 1].t : 0;
      await update();
      snapHeat();
      every(el, 3000, snapHeat);
      every(el, 30000, () => { update(); checkAlerts(); });
    }
  };

  /* ================================================================
     3. VOLUME PROFILE
     ================================================================ */
  const VP_PERIODS = [["D", "Daily"], ["W", "Weekly"], ["M", "Monthly"], ["15d", "15 days"],
    ["2M", "2 months"], ["3M", "3 months"], ["6M", "6 months"], ["1Y", "Yearly"]];
  function vpPeriodRange(period, now) {
    now = now || Date.now();
    if (["D", "W", "M"].includes(period)) {
      const start = anchorStart(period, now);
      return { start, prevStart: prevAnchorStart(period, now), end: now };
    }
    const days = { "15d": 15, "2M": 61, "3M": 92, "6M": 183, "1Y": 365 }[period] || 30;
    const start = now - days * 864e5;
    return { start, prevStart: start - days * 864e5, end: now };
  }
  const VP_SRC_TF = { D: "1m", W: "5m", M: "15m", "15d": "15m", "2M": "1h", "3M": "1h", "6M": "4h", "1Y": "12h" };
  const volumeProfileTool = {
    id: "volume-profile", name: "Volume Profile",
    tags: ["POC", "VAH/VAL", "Naked POC"],
    desc: "Where business was actually done: point of control, 70% value area, high/low volume nodes, naked POCs and dual-POC detection — daily to yearly, built from lower-timeframe candles.",
    related: ["tpo", "order-flow", "confluence-zones", "anchored-vwap"],
    stats: [["8", "Periods daily → yearly"], ["1m", "Finest source candles"], ["3", "Row sizes"], ["70%", "Value area"]],
    guide: GUIDE("Volume profile rotates volume onto the price axis. The POC is the busiest level, the value area holds roughly 70% of traded volume, high-volume nodes (HVN) act like shelves, and thin low-volume nodes (LVN) are where price tends to travel fast. Profiles here are built from lower-timeframe candles (1m for daily up to 12h for yearly), with taker buy/sell split per row.",
      ["Price accepted above the value area suggests buyers control the auction; rejection back inside is a fade setup for many traders.",
       "A naked POC from a prior period — never revisited since — often acts like a magnet.",
       "Dual POC (two busy shelves) usually means two-sided trade or a balance inside a larger balance; the LVN between them is the fast lane.",
       "Start with Weekly + Normal rows for swing levels, Daily for intraday."],
      [["How is it calculated?", "Each source candle's volume is spread across the price rows it spans, split into taker buy (green) and taker sell (purple) by the candle's taker-buy share. The value area expands two rows at a time from the POC until it holds 70%."],
       ["What is a naked POC?", "A previous period's POC that price has not traded back to since. They are drawn in purple until revisited."],
       ...stdFaq("Volume Profile")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", period: "W", rows: 48, market: ctx.market || "futures" };
      const symId = uid("vp-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Period")}${segHtml("vp-period", VP_PERIODS, S.period)}
        ${ctlLabel("Rows")}${segHtml("vp-rows", [[72, "Fine"], [48, "Normal"], [28, "Coarse"]], S.rows)}
        ${ctlLabel("Market")}${segHtml("vp-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "vp-period", v => { S.period = v; update(); });
      wireSeg(bar, "vp-rows", v => { S.rows = +v; update(); });
      wireSeg(bar, "vp-market", v => { S.market = v; update(); });
      async function update() {
        setLoading(out, `Building ${esc(S.period)} profile from ${VP_SRC_TF[S.period]} candles…`);
        const { start, prevStart, end } = vpPeriodRange(S.period);
        const srcTf = VP_SRC_TF[S.period];
        const bars = Math.min(6000, Math.ceil((end - prevStart) / TF_MS[srcTf]) + 6); /* API paginates; 2600 truncated 15d/2M/3M previous periods */
        const [k, tick, chartK] = await Promise.all([
          K(S.symbol, srcTf, bars, S.market), ticker(S.symbol, S.market),
          K(S.symbol, S.period === "D" ? "15m" : S.period === "W" ? "1h" : "4h", 220, S.market)
        ]);
        if (!alive()) return;
        const cur = k.filter(c => c.time >= start);
        const prev = k.filter(c => c.time >= prevStart && c.time < start);
        if (cur.length < 4) { out.innerHTML = demoNote(k, tick) + emptyState("Not enough candles", "The source feed returned too few candles for this period."); return; }
        const vp = ind.volumeProfile(cur, S.rows);
        const prevVp = prev.length >= 4 ? ind.volumeProfile(prev, S.rows) : null;
        const price = pickPrice(tick && tick.lastPrice, cur[cur.length - 1].close);
        /* naked POCs: prior periods of same type (daily/weekly/monthly sessions) */
        let naked = [];
        if (["D", "W", "M"].includes(S.period)) {
          const sess = await sessionProfiles(S.symbol, S.market, S.period, S.period === "D" ? 20 : 10);
          if (!alive()) return;
          naked = sess.sessions.filter(s => s.naked).slice(0, 6);
        }
        const dist = p => p === null || p === undefined ? null : (p / price - 1) * 100;
        const levelRow = (name, p, extra) => `<tr><td><b>${name}</b></td><td>${fmt(p)}</td>
          <td class="${cls(dist(p))}">${pct(dist(p))}</td><td style="text-align:left">${extra || ""}</td></tr>`;
        out.innerHTML = demoNote(k, tick) + `
        <div class="kpis">
          ${kpi("POC", fmt(vp.poc), pct(dist(vp.poc)) + " from price")}
          ${kpi("Value area high", fmt(vp.vah), pct(dist(vp.vah)))}
          ${kpi("Value area low", fmt(vp.val), pct(dist(vp.val)))}
          ${kpi("Price vs value", price > vp.vah ? "Above value" : price < vp.val ? "Below value" : "Inside value", fmt(price))}
          ${kpi("Dual POC", vp.dualPoc ? fmt(vp.dualPoc) : "None", vp.dualPoc ? "second shelf — dual distribution" : "single distribution")}
          ${kpi("Previous POC", prevVp ? fmt(prevVp.poc) : "—", prevVp ? pct(dist(prevVp.poc)) : "")}
        </div>
        ${chartWrap("Price with " + esc(S.period) + " profile (right panel, same price scale)", "vp-chart", "tall")}
        <div style="height:14px"></div>
        ${chartWrap(vp.buySellKnown
          ? "Developing profile — buy (green) / sell (purple) split per row"
          : "Developing profile — buy/sell split unavailable on this venue (taker data not published)", "vp-profile", "tall")}
        <h3 style="margin:18px 0 8px">Levels</h3>
        ${table(["Level", "Price", "Distance", "Note"], [
          levelRow("POC (developing)", vp.poc, "busiest price of the period"),
          levelRow("VAH", vp.vah, "top of 70% value area"),
          levelRow("VAL", vp.val, "bottom of 70% value area"),
          vp.dualPoc ? levelRow("Dual POC", vp.dualPoc, "second high-volume shelf") : "",
          prevVp ? levelRow("Previous POC", prevVp.poc, "") : "",
          prevVp ? levelRow("Previous VAH", prevVp.vah, "") : "",
          prevVp ? levelRow("Previous VAL", prevVp.val, "") : "",
          ...naked.map(s => levelRow("Naked POC " + dstr(s.start), s.vp.poc, "not revisited since")),
          ...(vp.hvn || []).slice(0, 5).map(p => levelRow("HVN", p, "high-volume node — shelf")),
          ...(vp.lvn || []).slice(0, 5).map(p => levelRow("LVN", p, "low-volume node — fast lane"))
        ].filter(Boolean))}
        ${note("Built from " + cur.length.toLocaleString() + " × " + srcTf + " " + S.market +
          " candles (" + dtstr(start) + " → now). Previous period: " + prev.length.toLocaleString() + " candles." +
          (k.length && k[0].time > prevStart + TF_MS[srcTf]
            ? " ⚠ Feed history starts " + dtstr(k[0].time) + ", so the previous period is truncated — its POC/VAH/VAL cover only the returned window."
            : ""))}
        `;
        drawCandles(out.querySelector("#vp-chart"), chartK,
          [{ data: ind.ema(closes(chartK), 50), color: "#a78bfa", label: "EMA 50" }],
          { height: 420, window: 160, profile: vp, hlines: [
            { value: vp.poc, color: "#f5b544", label: "POC " + CH.fmtPrice(vp.poc), dash: false },
            { value: vp.vah, color: "#22d3ee", label: "VAH " + CH.fmtPrice(vp.vah) },
            { value: vp.val, color: "#22d3ee", label: "VAL " + CH.fmtPrice(vp.val) },
            ...(vp.dualPoc ? [{ value: vp.dualPoc, color: "#a855f7", label: "Dual POC " + CH.fmtPrice(vp.dualPoc) }] : [])
          ] });
        CH.drawProfile(out.querySelector("#vp-profile"), vp,
          { height: 420, price, naked: naked.map(s => s.vp.poc), prev: prevVp });
      }
      await update();
      every(el, 60000, update);
    }
  };

  /* ================================================================
     4. TPO CHART
     ================================================================ */
  function tzOffsetMs(tz, date) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour12: false,
        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(date).reduce((a, p) => (a[p.type] = p.value, a), {});
      const asUTC = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute, +parts.second);
      return asUTC - date.getTime();
    } catch (e) { return 0; }
  }
  function sessionStartFor(clock, now) {
    /* clock: UTC 00:00 · London 08:00 Europe/London · NY 09:30 America/New_York */
    const conf = { UTC: ["UTC", 0, 0], London: ["Europe/London", 8, 0], NY: ["America/New_York", 9, 30] }[clock];
    const [tz, hh, mm] = conf;
    const off = tzOffsetMs(tz, new Date(now));
    const local = new Date(now + off);
    let startLocal = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hh, mm);
    if (startLocal > now + off) startLocal -= 864e5;
    return startLocal - off;
  }
  const TPO_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  const tpoTool = {
    id: "tpo", name: "TPO Chart",
    tags: ["Market Profile", "IB", "Day type"],
    desc: "Market Profile letters per 30 minutes: initial balance, open type, Dalton day type, naked POCs, poor highs/lows and a plain-English read of the session.",
    related: ["volume-profile", "order-flow", "confluence-zones", "anchored-vwap"],
    stats: [["30m", "Letter period"], ["3", "Session clocks"], ["1–7", "Sessions + composite"], ["20", "Sessions of naked POCs"]],
    guide: GUIDE("A TPO (Market Profile) chart prints a letter for each 30-minute period at every price traded. Time is the auction's vote: a fat middle means balance, a stretched one-sided profile means a trending day. The initial balance (IB, first hour) frames the day; extensions beyond it show initiative trade.",
      ["The widest row is the TPO point of control — where time was spent. Value area holds 70% of letters.",
       "Poor highs/lows (flat, multi-letter extremes) are unfinished auctions and are often revisited; single-print tails show rejection.",
       "IB extensions of 1.5×–2× the IB range mark strong directional days; failure back inside the IB often rotates to the other side.",
       "The 80% rule (returning into prior value tends to traverse it) is a tendency, not a law — treat it as context."],
      [["TPO vs volume profile?", "TPO measures time at price; volume profile measures traded volume. This tool shows both POCs — when they agree, the level matters more."],
       ["Which session clock?", "UTC for crypto-native days, London 08:00 and New York 09:30 for the sessions that move traditional risk. Daylight saving is handled."],
       ...stdFaq("TPO Chart")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", clock: "UTC", sessions: 1, market: ctx.market || "futures" };
      const symId = uid("tpo-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Session clock")}${segHtml("tpo-clock", [["UTC", "UTC 00:00"], ["London", "London 08:00"], ["NY", "New York 09:30"]], S.clock)}
        ${ctlLabel("Sessions")}${segHtml("tpo-sessions", [[1, "1"], [2, "2"], [3, "3"], [5, "5"], [7, "7"]], S.sessions)}
        ${ctlLabel("Market")}${segHtml("tpo-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "tpo-clock", v => { S.clock = v; update(); });
      wireSeg(bar, "tpo-sessions", v => { S.sessions = +v; update(); });
      wireSeg(bar, "tpo-market", v => { S.market = v; update(); });
      async function update() {
        setLoading(out, `Building letter profile…`);
        const now = Date.now();
        const curStart = sessionStartFor(S.clock, now);
        const daysNeeded = Math.max(S.sessions + 2, 22);
        const [k30, tick] = await Promise.all([
          K(S.symbol, "30m", daysNeeded * 48 + 48, S.market), ticker(S.symbol, S.market)
        ]);
        if (!alive()) return;
        const price = pickPrice(tick && tick.lastPrice, k30[k30.length - 1].close);
        const sessionOf = start => k30.filter(c => c.time >= start && c.time < start + 864e5);
        const starts = [];
        for (let s = 0; s < Math.max(S.sessions, 21); s++) starts.push(curStart - s * 864e5);
        const cur = sessionOf(curStart);
        if (cur.length < 2) { out.innerHTML = demoNote(k30, tick) + emptyState("Session just opened", "Fewer than two 30-minute periods have traded in this session yet."); return; }
        const prev = sessionOf(curStart - 864e5);
        /* letter profile (composite merges selected sessions) */
        const profileCandles = [];
        for (let s = 0; s < S.sessions; s++) profileCandles.push(...sessionOf(curStart - s * 864e5));
        const lo = Math.min.apply(null, profileCandles.map(c => c.low));
        const hi = Math.max.apply(null, profileCandles.map(c => c.high));
        const step = CH.niceRowStep(hi - lo, 30);
        const rowLo = Math.floor(lo / step) * step;
        const nRows = Math.max(6, Math.ceil((hi - rowLo) / step));
        const rows = Array.from({ length: nRows }, (_, i) => ({
          price: rowLo + step * (i + 0.5), letters: "", count: 0 }));
        profileCandles.forEach(c => {
          const sessStart = curStart - Math.floor((curStart - c.time) / 864e5) * 864e5;
          const periodIdx = Math.min(47, Math.floor((c.time - sessStart) / 18e5));
          const letter = TPO_LETTERS[periodIdx] || "?";
          const a = Math.max(0, Math.floor((c.low - rowLo) / step));
          const b = Math.min(nRows - 1, Math.floor((c.high - rowLo) / step));
          for (let i = a; i <= b; i++) { rows[i].letters += letter; rows[i].count++; }
        });
        const pocRow = rows.reduce((best, r) => r.count > best.count ? r : best, rows[0]);
        const totalLetters = rows.reduce((a, r) => a + r.count, 0);
        let vaUp = rows.indexOf(pocRow), vaDown = vaUp, acc = pocRow.count;
        while (acc < totalLetters * 0.7 && (vaUp < nRows - 1 || vaDown > 0)) {
          const upSum = (rows[vaUp + 1] ? rows[vaUp + 1].count : 0) + (rows[vaUp + 2] ? rows[vaUp + 2].count : 0);
          const downSum = (rows[vaDown - 1] ? rows[vaDown - 1].count : 0) + (rows[vaDown - 2] ? rows[vaDown - 2].count : 0);
          if (upSum >= downSum && vaUp < nRows - 1) { vaUp = Math.min(nRows - 1, vaUp + 2); acc += upSum; }
          else if (vaDown > 0) { vaDown = Math.max(0, vaDown - 2); acc += downSum; }
          else break;
        }
        const vah = rowLo + step * (vaUp + 1), val = rowLo + step * vaDown;
        const singlePrints = rows.filter(r => r.count === 1);
        rows.forEach(r => { r.single = r.count === 1; });
        const topRow = rows[nRows - 1], botRow = rows[0];
        const poorHigh = topRow.count >= 2, poorLow = botRow.count >= 2;
        topRow.poorHigh = poorHigh; botRow.poorLow = poorLow;
        /* IB + 10-session average */
        const ibCandles = cur.slice(0, 2);
        const ibHi = Math.max.apply(null, ibCandles.map(c => c.high));
        const ibLo = Math.min.apply(null, ibCandles.map(c => c.low));
        const ibRange = ibHi - ibLo;
        const ibHist = starts.slice(1, 11).map(st => {
          const s = sessionOf(st).slice(0, 2);
          return s.length === 2 ? Math.max(s[0].high, s[1].high) - Math.min(s[0].low, s[1].low) : null;
        }).filter(fin);
        const ibAvg = ibHist.length ? ibHist.reduce((a, v) => a + v, 0) / ibHist.length : null;
        const sessHi = Math.max.apply(null, cur.map(c => c.high));
        const sessLo = Math.min.apply(null, cur.map(c => c.low));
        const extUp = ibRange ? (sessHi - ibHi) / ibRange : 0;
        const extDown = ibRange ? (ibLo - sessLo) / ibRange : 0;
        /* volume POC/VA from 5m session candles */
        const k5 = await K(S.symbol, "5m", 320, S.market);
        if (!alive()) return;
        const sess5 = k5.filter(c => c.time >= curStart);
        const volVp = sess5.length >= 6 ? ind.volumeProfile(sess5, 40) : null;
        /* open type + day type + rotation factor */
        const prevVah = prev.length ? (() => { const s = sessionOf(curStart - 864e5);
          return Math.max.apply(null, s.map(c => c.high)); })() : null;
        const open = cur[0].open;
        const first = cur[0];
        let openType = "Open auction";
        if (Math.abs(first.close - first.open) > (first.high - first.low) * 0.65)
          openType = first.close > first.open ? "Open-drive up" : "Open-drive down";
        else if ((first.high - Math.max(first.open, first.close)) > (first.high - first.low) * 0.45 ||
                 (Math.min(first.open, first.close) - first.low) > (first.high - first.low) * 0.45)
          openType = "Open rejection / reversal";
        else if (prevVah && (open > prevVah || open < Math.min.apply(null, prev.map(c => c.low))))
          openType = "Open test-drive (gap outside prior range)";
        const range = sessHi - sessLo;
        const closeLoc = range ? (price - sessLo) / range : 0.5;
        let dayType = "Normal day";
        if (extUp > 1 && extDown > 1) dayType = "Neutral day (both IB sides extended)";
        else if ((extUp >= 2 || extDown >= 2) && (closeLoc > 0.85 || closeLoc < 0.15)) dayType = "Trend day";
        else if (extUp >= 1 || extDown >= 1) dayType = "Normal variation day";
        else if (range < ibRange * 1.15) dayType = "Non-trend / balanced day";
        let rotation = 0, lastDir = 0;
        for (let i = 1; i < cur.length; i++) {
          const dir = cur[i].high > cur[i - 1].high && cur[i].low >= cur[i - 1].low ? 1
            : cur[i].low < cur[i - 1].low && cur[i].high <= cur[i - 1].high ? -1 : 0;
          if (dir !== 0) { if (lastDir !== 0 && dir !== lastDir) rotation++; lastDir = dir; }
        }
        /* shape + controller */
        const pocLoc = range ? (pocRow.price - sessLo) / range : 0.5;
        const shape = dayType.startsWith("Trend") ? "Trend profile"
          : pocLoc > 0.62 ? "P-shape (short covering / buyers lifted value)"
          : pocLoc < 0.38 ? "b-shape (long liquidation / sellers pressed value)"
          : "D-shape (balanced)";
        const buyerScore = Math.max(0, Math.min(100, Math.round(50 + (closeLoc - 0.5) * 60 + (extUp - extDown) * 8)));
        const controller = buyerScore >= 58 ? "Buyers in control" : buyerScore <= 42 ? "Sellers in control" : "Two-sided / balanced";
        /* naked POCs last 20 sessions */
        const naked = [];
        starts.slice(1, 21).forEach(st => {
          const s = sessionOf(st);
          if (s.length < 12) return;
          const sLo = Math.min.apply(null, s.map(c => c.low)), sHi = Math.max.apply(null, s.map(c => c.high));
          const sStep = CH.niceRowStep(sHi - sLo, 26);
          const counts = new Map();
          s.forEach(c => {
            const a = Math.floor((c.low - sLo) / sStep), b = Math.floor((c.high - sLo) / sStep);
            for (let i = a; i <= b; i++) counts.set(i, (counts.get(i) || 0) + 1);
          });
          let bestI = 0, bestC = -1;
          counts.forEach((cnt, i) => { if (cnt > bestC) { bestC = cnt; bestI = i; } });
          const poc = sLo + sStep * (bestI + 0.5);
          const later = k30.filter(c => c.time >= st + 864e5);
          if (!later.some(c => c.low <= poc && poc <= c.high)) naked.push({ start: st, poc });
        });
        /* star S/R zones */
        const zoneCands = [
          { price: vah, label: "Value area high", stars: 2 },
          { price: val, label: "Value area low", stars: 2 },
          { price: pocRow.price, label: "TPO POC", stars: 3 },
          ...(volVp ? [{ price: volVp.poc, label: "Volume POC", stars: Math.abs(volVp.poc - pocRow.price) < step ? 3 : 2 }] : []),
          { price: ibHi + ibRange * 1.5, label: "IB +1.5× extension", stars: 1 },
          { price: ibLo - ibRange * 1.5, label: "IB −1.5× extension", stars: 1 },
          ...naked.slice(0, 4).map(n => ({ price: n.poc, label: "Naked POC " + dstr(n.start), stars: 2 }))
        ].filter(z => fin(z.price));
        const read = `${controller}. ${dayType} so far with a ${shape.split(" (")[0].toLowerCase()}: ` +
          `value sits at ${fmt(val)}–${fmt(vah)} around the ${fmt(pocRow.price)} POC, price is ` +
          `${price > vah ? "above value (initiative buying unless it falls back in)" : price < val ? "below value (initiative selling unless it reclaims)" : "inside value (balance — extremes offer the better location)"}. ` +
          `IB ${fmt(ibLo)}–${fmt(ibHi)}${ibAvg ? ` (${(ibRange / ibAvg).toFixed(2)}× the 10-session average)` : ""}; ` +
          `${extUp >= 1 ? "upside extension " + extUp.toFixed(1) + "× IB. " : ""}${extDown >= 1 ? "downside extension " + extDown.toFixed(1) + "× IB. " : ""}` +
          `${poorHigh ? "Poor high overhead is unfinished business. " : ""}${poorLow ? "Poor low below is unfinished business. " : ""}` +
          `Rotation factor ${rotation} (${rotation >= 6 ? "choppy, two-sided" : "directional"}).`;
        out.innerHTML = demoNote(k30, tick) + `
        <div class="kpis">
          ${kpi("TPO POC", fmt(pocRow.price), pocRow.count + " letters")}
          ${kpi("Value area", fmt(val) + " – " + fmt(vah), "70% of letters")}
          ${kpi("Volume POC", volVp ? fmt(volVp.poc) : "—", volVp ? "from 5m candles" : "")}
          ${kpi("Initial balance", fmt(ibLo) + " – " + fmt(ibHi),
            ibAvg ? (ibRange / ibAvg).toFixed(2) + "× 10-session avg" : "first hour")}
          ${kpi("Open type", openType, "open " + fmt(open))}
          ${kpi("Day type", dayType, shape)}
          ${kpi("Controller", controller, "buyer score " + buyerScore + "/100")}
          ${kpi("Session range", fmt(sessLo) + " – " + fmt(sessHi), pct(range / price * 100) + " · rotation " + rotation)}
        </div>
        <div class="panel" style="margin-bottom:14px"><h3 style="margin-bottom:6px">Plain-English read</h3>
          <p class="muted">${esc(read)}</p>
          <p class="small" style="margin-top:8px"><b>If/then:</b>
            holding above ${fmt(vah)} keeps initiative buyers in charge toward ${fmt(ibHi + ibRange * 1.5)};
            losing ${fmt(val)} opens ${fmt(ibLo - ibRange * 1.5)}; back inside value, expect rotation toward the ${fmt(pocRow.price)} POC.</p></div>
        <div class="cols">
          <div>${chartWrap("Letter profile — " + (S.sessions > 1 ? S.sessions + "-session composite" : "current session") +
            " (" + esc(S.clock) + " clock, 30m letters)", "tpo-chart", "tall")}</div>
          <div>
            <h3 style="margin-bottom:8px">Support / resistance zones</h3>
            ${table(["Zone", "Price", "Distance", "Strength"],
              zoneCands.sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price))
                .map(z => `<tr><td style="text-align:left">${esc(z.label)}</td><td>${fmt(z.price)}</td>
                  <td class="${cls((z.price / price - 1) * 100)}">${pct((z.price / price - 1) * 100)}</td>
                  <td style="color:${AMBER}">${"★".repeat(z.stars)}${"☆".repeat(3 - z.stars)}</td></tr>`))}
            <h3 style="margin:16px 0 8px">Session facts</h3>
            ${table(["Fact", "Value"], [
              ["Poor high", poorHigh ? "Yes — flat multi-letter top at " + fmt(hi) : "No — single-print/auction tail"],
              ["Poor low", poorLow ? "Yes — flat multi-letter bottom at " + fmt(lo) : "No — single-print/auction tail"],
              ["Single prints", singlePrints.length + " row(s)" + (singlePrints.length ? " near " + singlePrints.slice(0, 3).map(r => fmt(r.price)).join(", ") : "")],
              ["IB extension up", extUp.toFixed(2) + "× IB"],
              ["IB extension down", extDown.toFixed(2) + "× IB"],
              ["Naked POCs (20 sessions)", naked.length ? naked.map(n => fmt(n.poc) + " (" + dstr(n.start) + ")").join(" · ") : "none"],
              ["Letters traded", cur.length + " / 48 periods this session"]
            ].map(([a, b]) => `<tr><td style="text-align:left"><b>${a}</b></td><td style="text-align:left;white-space:normal">${esc(b)}</td></tr>`))}
          </div>
        </div>
        ${note("Letters: A = first 30 minutes after the " + S.clock + " session open, then B, C… Value area = 70% of letters, expanded two rows at a time. Star ratings combine level type and TPO/volume POC agreement — a guide to location quality, not a promise.")}
        `;
        CH.drawTPO(out.querySelector("#tpo-chart"), rows,
          { height: Math.max(420, Math.min(640, nRows * 17 + 60)), poc: pocRow.price, vah, val,
            ibHi, ibLo, price,
            caption: "Each letter = one 30-minute period · shaded = value area · purple = single prints" });
      }
      await update();
      every(el, 120000, update);
    }
  };

  /* ================================================================
     5. SECTOR SCREENER (free) — compact terminal (v4.1)
     Layout/speed pass only: the aggregation maths is unchanged
     (exact rolling 1H/4H from 1m candles, 24H from tickers, median
     or cap-weighted with a 20% per-coin cap, rotation = 24H rank
     minus 1H rank). First paint is progressive (24H table as soon
     as tickers land, 1H/4H fill in during the scan), the last
     completed scan is cached (memory + localStorage) and painted
     instantly on revisit while a fresh scan runs, and the tool
     auto-refreshes every 60s (paused while the tab is hidden or
     the tool is unmounted, via every()).
     ================================================================ */
  /* Prefs + last-scan snapshots live outside render() so the shell's
     periodic remount and SPA revisits keep market/weighting/sort and
     paint instantly instead of resetting to a 14s "Scanning…". */
  const SEC_PREFS = { market: "binance-futures", weighting: "median",
    filter: "all", sort: { key: "h24", dir: -1 }, expanded: null, showEco: false };
  const SEC_MEM = {}; /* market -> snapshot */
  const SEC_LS_PREFIX = "fft_sector_screener_v1_";
  function secLoadCache(market) {
    let snap = SEC_MEM[market] || null;
    if (!snap) {
      try {
        const raw = localStorage.getItem(SEC_LS_PREFIX + market);
        if (raw) snap = JSON.parse(raw);
      } catch (e) { snap = null; }
    }
    if (!snap || !fin(snap.t) || !snap.members ||
        typeof snap.members !== "object" || !Object.keys(snap.members).length)
      return null;
    if (Date.now() - snap.t > 30 * 6e4) return null; /* v4.4: >30m snapshot is too stale to paint as current */
    SEC_MEM[market] = snap;
    return snap;
  }
  function secSaveCache(snap) {
    try {
      const copy = JSON.parse(JSON.stringify(snap));
      SEC_MEM[snap.market] = copy;
      try { localStorage.setItem(SEC_LS_PREFIX + snap.market, JSON.stringify(copy)); }
      catch (e) { /* quota / private mode: memory cache still works */ }
    } catch (e) { /* never let caching break the tool */ }
  }
  const sectorScreenerTool = {
    id: "sector-screener", name: "Sector Screener", free: true, noSymbol: true, noTf: true,
    tags: ["Rotation", "26 sectors", "Spot + Futures"],
    desc: "See which crypto narrative money is rotating into: 26 sectors and 1,092 mapped coins, ranked by exact rolling 1H, 4H and 24H change — median or cap-weighted.",
    related: ["rsi-screener", "futures-screener", "trend-screener", "confluence-dashboard"],
    stats: [["26", "Sectors"], ["1,092", "Coins mapped"], ["3", "Markets"], ["60s", "Auto-refresh"]],
    guide: GUIDE("Coins that share a story tend to move together. This screener maps the market into 26 sectors and ranks each sector two ways: median member change (one pumping coin cannot fake a sector) and cap-weighted change with a 20% cap per coin (where the money actually is). Changes are exact rolling windows — versus the price precisely 1H / 4H / 24H ago.",
      ["A sector leading on both 1H and 24H has the strongest momentum.",
       "Climbing the 1H ranking while still low on the day usually means fresh money rotating in — see the rotation strips.",
       "Median and cap-weighted disagreeing usually means one large coin is dragging the sector.",
       "Click any sector to drill into its member coins, then check leaders with the order-flow tools."],
      [["Is the 1H change measured from the top of the hour?", "No. It is a rolling change versus the price exactly 60 minutes ago, read from 1-minute candles."],
       ["How many coins are mapped?", "The full sector map (shown in the header stats); members without a live ticker on the selected market are excluded and counted."],
       ...stdFaq("Sector Screener")]),
    async render(el, ctx) {
      const MARKETS = [["binance-spot", "Spot"], ["binance-futures", "Futures"],
        ["bybit-perps", "Bybit perps"]];
      const S = { market: MARKETS.some(m => m[0] === SEC_PREFS.market) ? SEC_PREFS.market : "binance-futures",
        weighting: SEC_PREFS.weighting === "cap" ? "cap" : "median",
        filter: SEC_PREFS.filter || "all",
        sort: { key: SEC_PREFS.sort.key || "h24", dir: SEC_PREFS.sort.dir || -1 },
        expanded: SEC_PREFS.expanded || null, showEco: !!SEC_PREFS.showEco,
        lastUpdate: null, priceUpdate: null, cacheAgeMs: 0, tickerStale: false, scanning: false, scanId: 0, nextRefreshAt: 0,
        showingCache: false, demoShown: false, capsState: "loading",
        progressDone: 0, progressTotal: 0, source: null };
      const savePrefs = () => { SEC_PREFS.market = S.market;
        SEC_PREFS.weighting = S.weighting; SEC_PREFS.filter = S.filter;
        SEC_PREFS.sort = { key: S.sort.key, dir: S.sort.dir };
        SEC_PREFS.expanded = S.expanded; SEC_PREFS.showEco = S.showEco; };
      const chip = "display:inline-flex;align-items:center;gap:4px;padding:2px 8px;" +
        "border:1px solid var(--line2,#2a303c);border-radius:99px;font-size:11px;" +
        "font-family:var(--font-mono,monospace);color:var(--muted,#a7adb8);white-space:nowrap";
      const sectorCount = (window.FFT_SECTORS || []).length || 26;
      /* Static compact terminal header lives in the toolbar region so
         progressive table repaints never rebuild the controls. */
      const { out, bar, alive } = mount(el, `
        <div style="display:flex;flex-wrap:wrap;gap:5px 8px;align-items:center;width:100%">
          <b style="font-size:15px;margin-right:2px">Sector Screener</b>
          <span id="sec-chip-live" style="${chip}">● CONNECTING</span>
          <span id="sec-chip-coins" style="${chip}">— coins</span>
          <span style="${chip}">${sectorCount} sectors</span>
          <span id="sec-chip-updated" style="${chip}">Updated —</span>
          <span id="sec-chip-next" style="${chip}">next refresh —</span>
        </div>
        <div id="sec-prog" style="width:100%;height:3px;background:var(--bg2,#070a0f);
          border-radius:99px;margin:7px 0 1px;overflow:hidden;visibility:hidden">
          <i style="display:block;height:100%;width:0%;background:var(--accent,#ff6a00);
            transition:width .3s"></i></div>
        <div style="display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;width:100%;margin-top:6px">
          ${ctlLabel("Market")}${segHtml("sec-market", MARKETS, S.market)}
          ${ctlLabel("Weighting")}${segHtml("sec-weight",
            [["median", "Median"], ["cap", "Cap-weighted"]], S.weighting)}
          ${ctlLabel("Ecosystems")}${segHtml("sec-eco",
            [["hide", "Hidden"], ["show", "Shown"]], S.showEco ? "show" : "hide")}
          ${ctlLabel("Filter")}${selectHtml("sec-filter",
            [["all", "All sectors"], ["in", "Rotating in"], ["out", "Rotating out"],
             ["green", "Mostly green 24H"], ["red", "Mostly red 24H"]], S.filter)}
          <button class="btn small ghost" id="sec-refresh" style="padding:5px 11px">Refresh</button>
          <span class="small muted" id="sec-meta"></span>
        </div>`);
      bar.style.display = "block";
      bar.style.marginBottom = "8px";
      const filterSel = bar.querySelector("#sec-filter");
      if (filterSel) filterSel.style.cssText = "padding:5px 8px;font-size:12.5px;border-radius:8px";
      out.innerHTML = `<div id="sec-demo"></div><div id="sec-strips"></div>
        <div id="sec-majors"></div>
        <div id="sec-table"><div class="skel-stack" aria-label="Scanning sectors"><div class="skel" style="height:44px"></div><div class="skel" style="height:260px"></div></div></div>
        <div id="sec-notes"></div>`;

      let rowsData = [], memberData = new Map(), majors = [], caps = null;
      let totalMapped = 0, liveCount = 0;
      const apiMarketOf = m => m === "binance-spot" ? "spot" : "futures";
      /* Venue label from the ACTUAL source (audit B-M): "Bybit perps"
         selection reads Binance-first, so Binance data must never be
         chipped as Bybit. */
      const venueLabel = () => {
        if (S.demoShown) return "simulated data";
        const mkt = apiMarketOf(S.market) === "spot" ? "spot" : "perps";
        if (S.source === "binance") return "Binance " + mkt;
        if (S.source === "bybit") return "Bybit " + mkt;
        if (S.source === "okx") return "OKX " + mkt + " (fallback)";
        return mkt === "spot" ? "spot (venue n/a)" : "perps (venue n/a)";
      };
      const timeSec = ts => new Date(ts).toLocaleTimeString([],
        { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });

      function updateChips() {
        const set = (id, text, style) => { const n = bar.querySelector(id);
          if (n) { n.textContent = text; if (style) n.style.cssText = chip + ";" + style; } };
        const cacheAge = S.showingCache && S.lastUpdate ? Date.now() - S.lastUpdate : 0;
        /* A snapshot is never LIVE, however fresh (audit B-M). */
        const staleShown = S.tickerStale || S.showingCache;
        const ageText = ms => ms < 60000 ? Math.max(1, Math.round(ms / 1000)) + "s old"
          : Math.round(ms / 60000) + "m old";
        set("#sec-chip-live",
          (S.demoShown ? "● SIMULATED" : staleShown ? "● CACHED" : "● LIVE") + " · " + venueLabel() +
            (S.showingCache ? " · snapshot " + ageText(cacheAge) + " · updating"
              : S.tickerStale ? " · last good prices · reconnecting"
              : S.scanning ? " · updating" : ""),
          "color:" + (S.demoShown || staleShown ? "var(--amber,#f5b544)" : "var(--green,#16c784)") +
            ";border-color:" + (S.demoShown || staleShown ? "rgba(245,181,68,.5)" : "rgba(22,199,132,.45)"));
        set("#sec-chip-coins", S.demoShown
          ? liveCount.toLocaleString() + " simulated · " + totalMapped.toLocaleString() + " mapped"
          : liveCount
            ? liveCount.toLocaleString() + " / " + totalMapped.toLocaleString() + " coins live"
            : totalMapped ? totalMapped.toLocaleString() + " coins mapped" : "— coins");
        set("#sec-chip-updated", S.showingCache && S.lastUpdate
          ? "Snapshot " + timeSec(S.lastUpdate) + " · " + ageText(cacheAge)
          : S.priceUpdate ? "Prices " + timeSec(S.priceUpdate) +
              (S.scanning ? " · scan running" : S.lastUpdate ? " · scan " + timeSec(S.lastUpdate) : "")
          : S.lastUpdate ? "Updated " + timeSec(S.lastUpdate) : "Updated —");
        const meta = bar.querySelector("#sec-meta");
        if (meta) meta.textContent = S.scanning
          ? (S.progressTotal
              ? "Scanning rolling 1H/4H · " + S.progressDone + " / " + S.progressTotal + " coins"
              : "Fetching tickers…")
          : (S.weighting === "median" ? "Median member change"
              : S.capsState === "live" ? "Cap-weighted · live market caps, 20% cap"
              : S.capsState === "stale" ? "Cap-weighted · stale market caps, 20% cap"
              : S.capsState === "loading" ? "Cap-weighted · loading market caps…"
              : "Cap-weighted · relative weights, 20% cap");
        const prog = bar.querySelector("#sec-prog");
        if (prog) {
          prog.style.visibility = S.scanning ? "visible" : "hidden";
          const fill = prog.querySelector("i");
          if (fill) fill.style.width = (S.progressTotal
            ? Math.round(S.progressDone / S.progressTotal * 100) : 4) + "%";
        }
        updateNextChip();
      }
      function updateNextChip() {
        const n = bar.querySelector("#sec-chip-next");
        if (!n) return;
        n.textContent = S.scanning ? "scanning…"
          : S.nextRefreshAt
            ? "next refresh " + Math.max(0, Math.ceil((S.nextRefreshAt - Date.now()) / 1000)) + "s"
            : "auto-refresh 60s";
      }

      /* Aggregation — identical maths to v4. */
      function buildRows() {
        const names = (window.FFT_SECTORS || []).map(s => s.name);
        const order = names.length ? names : Array.from(memberData.keys());
        rowsData = order.map(name => {
          const members = memberData.get(name) || [];
          const agg = key => {
            const vals = members.map(m => m[key]).filter(fin);
            return { med: ind.median(vals),
              cw: capWeighted(members, key, m => m.mcap || m.w, 0.20) };
          };
          const h1 = agg("h1"), h4 = agg("h4"), h24 = agg("h24");
          return { name, members: members.length,
            volume: members.reduce((a, m) => a + (fin(m.volume) ? m.volume : 0), 0),
            breadth: (() => { const withH24 = members.filter(m => fin(m.h24));
              return withH24.length
                ? withH24.filter(m => m.h24 > 0).length / withH24.length * 100 : null; })(),
            h1m: h1.med, h1c: h1.cw, h4m: h4.med, h4c: h4.cw,
            h24m: h24.med, h24c: h24.cw,
            top: members.filter(m => fin(m.h24))
              .sort((a, b) => b.h24 - a.h24)[0] || null };
        }); /* all sectors always listed; empty ones show — (demo/blocked) */
      }
      const val = (r, key) => S.weighting === "median" ? r[key + "m"] : r[key + "c"];

      function renderData() {
        if (!rowsData.length) return;
        out.removeAttribute("aria-busy");
        const isEco = r => /Ecosystem$/.test(r.name);
        const populated = rowsData.filter(r => r.members > 0 && (S.showEco || !isEco(r)));
        const ranked = key => populated.slice()
          .sort((a, b) => (val(b, key) ?? -1e9) - (val(a, key) ?? -1e9));
        const rankOf = (list, name) => list.findIndex(r => r.name === name) + 1;
        const byH1 = ranked("h1"), byH24 = ranked("h24");
        rowsData.forEach(r => {
          r.h1 = val(r, "h1"); r.h4 = val(r, "h4"); r.h24 = val(r, "h24");
          r.flow = r.h1;
          r.rankH1 = rankOf(byH1, r.name); r.rankH24 = rankOf(byH24, r.name);
          r.rotation = r.rankH24 - r.rankH1;
        });
        const leading = byH24.slice(0, 3);
        const rotatingIn = populated.filter(r => r.rotation >= 3 && r.h1 > 0)
          .sort((a, b) => b.rotation - a.rotation).slice(0, 4);
        const rotatingOut = populated.filter(r => r.rotation <= -3 && r.h1 < 0)
          .sort((a, b) => a.rotation - b.rotation).slice(0, 4);

        const demoBox = out.querySelector("#sec-demo");
        const cacheAgeMs = S.showingCache && S.lastUpdate ? Date.now() - S.lastUpdate : 0;
        if (demoBox) demoBox.innerHTML = (!S.demoShown && cacheAgeMs > 90000)
          ? `<div class="banner show" style="margin:0 0 8px;padding:8px 12px">Showing the cached snapshot from <b>${timeSec(S.lastUpdate)}</b> (${Math.round(cacheAgeMs / 60000)}m old) while a fresh scan runs — rankings below will update and may re-rank. Cached values are never labeled live.</div>`
          : S.demoShown
          ? `<div class="banner show" style="margin:0 0 8px;padding:8px 12px">Live exchange data is unreachable from this browser right now (network, CORS or regional block), so you are seeing clearly-labeled <b>simulated data</b>${S.showingCache ? " (cached snapshot, updating…)" : ""} — one coherent simulated market, same price in every tool. The tool logic is identical.</div>`
          : "";

        const pill = (r, inner) => `<button type="button" data-pill="${esc(r.name)}"
          title="Show ${esc(r.name)} coins" style="display:inline-flex;gap:5px;align-items:center;
          padding:2px 8px;border:1px solid var(--line2,#2a303c);border-radius:99px;background:none;
          color:var(--text,#f4f1ea);font-size:11.5px;font-family:var(--font-mono,monospace);
          cursor:pointer;white-space:nowrap"><b style="font-family:var(--font-ui,sans-serif)">${esc(r.name)}</b>${inner}</button>`;
        const stripGroup = (title, list, inner) =>
          `<span style="display:inline-flex;flex-wrap:wrap;gap:4px;align-items:center">
            <span style="font-size:10.5px;font-weight:700;text-transform:uppercase;
              letter-spacing:.07em;color:var(--faint,#7c8594)">${title}</span>
            ${list.length ? list.map(r => pill(r, inner(r))).join("")
              : `<span class="small muted">—</span>`}</span>`;
        const strips = out.querySelector("#sec-strips");
        if (strips) strips.innerHTML =
          `<div style="display:flex;flex-wrap:wrap;gap:5px 16px;margin:0 0 6px">
            ${stripGroup("Leading", leading,
              r => `<span class="${cls(r.h24)}">24H ${pct(r.h24)}</span>`)}
            ${stripGroup("Rotating in", rotatingIn,
              r => `<span class="pos">▲${r.rotation}</span><span class="${cls(r.h1)}">1H ${pct(r.h1)}</span>`)}
            ${stripGroup("Rotating out", rotatingOut,
              r => `<span class="neg">▼${Math.abs(r.rotation)}</span><span class="${cls(r.h1)}">1H ${pct(r.h1)}</span>`)}
          </div>`;

        const majorsBox = out.querySelector("#sec-majors");
        if (majorsBox) majorsBox.innerHTML = majors.length
          ? `<div style="display:flex;flex-wrap:wrap;gap:4px 8px;align-items:center;margin:0 0 7px">
              <span style="font-size:10.5px;font-weight:700;text-transform:uppercase;
                letter-spacing:.07em;color:var(--faint,#7c8594)">Majors 24H</span>
              ${majors.map(m => `<span style="${chip}"><b style="color:var(--text,#f4f1ea)">${esc(m.base)}</b>
                $${fmt(m.price)} <span class="${cls(m.h24)}">${pct(m.h24)}</span></span>`).join("")}
            </div>` : "";

        let shown = S.showEco ? rowsData : rowsData.filter(r => !isEco(r));
        if (S.filter === "in") shown = shown.filter(r => r.rotation >= 3);
        else if (S.filter === "out") shown = shown.filter(r => r.rotation <= -3);
        else if (S.filter === "green") shown = shown.filter(r => r.breadth !== null && r.breadth >= 50);
        else if (S.filter === "red") shown = shown.filter(r => r.breadth !== null && r.breadth < 50);
        const sorted = sortRows(shown, S.sort);
        const maxAbs = Math.max.apply(null,
          rowsData.map(r => Math.abs(r.h1 || 0)).concat([0.01]));
        const td = "padding:5px 8px;font-size:12.5px";
        const th = "padding:5px 8px";
        const cols = [
          { key: "name", label: "Sector" }, { key: "h1", label: "Flow 1H" },
          { key: "h1", label: "1H" }, { key: "h4", label: "4H" },
          { key: "h24", label: "24H" }, { key: "breadth", label: "Breadth" },
          { key: "volume", label: "Volume 24H" },
          { key: "members", label: "Coins" }, { key: "top", label: "Top coin 24H" }];
        const headHtml = `<th style="${th}">#</th>` + cols.map(c =>
          `<th data-sort="${esc(c.key)}" title="Sort" style="${th};cursor:pointer;text-align:${c.key === "name" ? "left" : "right"}">${c.label}${S.sort.key === c.key ? (S.sort.dir > 0 ? " ↑" : " ↓") : ""}</th>`).join("");
        const memberRows = name => {
          const members = (memberData.get(name) || []).slice()
            .sort((a, b) => (b.h24 ?? -1e9) - (a.h24 ?? -1e9));
          return `<div style="font-size:12.5px;margin:2px 0 6px"><b>${esc(name)}</b>
              <span class="muted">— ${members.length} coins</span></div>
            <div class="tablewrap"><table><thead><tr>
              ${["Coin", "Price", "1H", "4H", "24H", caps ? "Market cap" : "Rel. weight"]
                .map(h => `<th style="${th}">${h}</th>`).join("")}
            </tr></thead><tbody>
            ${members.map(m => `<tr><td style="${td}"><b>${esc(m.base)}</b></td>
              <td style="${td}">${fmt(m.price)}</td>
              <td style="${td}" class="${cls(m.h1)}">${pct(m.h1)}</td>
              <td style="${td}" class="${cls(m.h4)}">${pct(m.h4)}</td>
              <td style="${td}" class="${cls(m.h24)}">${pct(m.h24)}</td>
              <td style="${td}">${m.mcap ? usd(m.mcap) : fmt(m.w, 2)}</td></tr>`).join("")}
            </tbody></table></div>`;
        };
        const tableBox = out.querySelector("#sec-table");
        if (tableBox) tableBox.innerHTML = `
        <div class="tablewrap"><table><thead><tr>${headHtml}</tr></thead><tbody>
        ${sorted.length ? sorted.map((r, i) => `
          <tr data-sector="${esc(r.name)}" style="cursor:pointer" title="Click for member coins">
            <td style="${td}" class="muted">${i + 1}</td>
            <td style="${td};text-align:left"><span class="sec-ic" aria-hidden="true">${esc(r.name.split(/\s+/).map(w => w[0]).join("").slice(0, 2).toUpperCase())}</span><b>${esc(r.name)}</b>
              <span class="muted" style="font-size:11px">#${r.rankH1 || "—"} 1H${Math.abs(r.rotation) >= 3
                ? ` · <span class="${r.rotation > 0 ? "pos" : "neg"}">${r.rotation > 0 ? "▲" : "▼"}${Math.abs(r.rotation)}</span>` : ""}</span></td>
            <td style="${td}"><div class="meter" style="min-width:64px;width:84px;height:8px;background:rgba(255,255,255,.08)">
              <i style="width:${Math.max(4, Math.min(100, Math.abs(r.h1 || 0) / maxAbs * 100))}%;
                background:${(r.h1 || 0) >= 0 ? GREEN : RED}"></i></div></td>
            <td style="${td}" class="${cls(r.h1)}"><b>${pct(r.h1)}</b></td>
            <td style="${td}" class="${cls(r.h4)}">${pct(r.h4)}</td>
            <td style="${td}" class="${cls(r.h24)}">${pct(r.h24)}</td>
            <td style="${td}" class="${r.breadth === null ? "" : r.breadth >= 50 ? "pos" : "neg"}"
              title="Share of member coins green on 24H">${r.breadth === null ? "—" : r.breadth.toFixed(0) + "%"}</td>
            <td style="${td}">${r.volume ? usd(r.volume) : "—"}</td>
            <td style="${td}">${r.members}</td>
            <td style="${td}">${r.top ? `<span class="sec-ic coin-ic" aria-hidden="true">${esc(r.top.base.slice(0, 2))}</span>` + esc(r.top.base) +
              ` <span class="${cls(r.top.h24)}">${pct(r.top.h24)}</span>` : "—"}</td></tr>
          ${S.expanded === r.name ? `<tr><td colspan="10" style="white-space:normal;padding:8px">
            ${memberRows(r.name)}</td></tr>` : ""}`).join("")
          : `<tr><td colspan="10" style="${td};text-align:left" class="muted">No sectors match this filter right now.</td></tr>`}
        </tbody></table></div>`;
        wireSort(out, S.sort, () => { savePrefs(); renderData(); });
        out.querySelectorAll("[data-sector]").forEach(tr => tr.onclick = () => {
          S.expanded = S.expanded === tr.dataset.sector ? null : tr.dataset.sector;
          savePrefs(); renderData();
        });
        out.querySelectorAll("[data-pill]").forEach(b => b.onclick = () => {
          S.expanded = b.dataset.pill; savePrefs(); renderData();
          const row = out.querySelector(`[data-sector="${CSS.escape(b.dataset.pill)}"]`);
          if (row) row.scrollIntoView({ block: "nearest", behavior: "smooth" });
        });

        const notes = out.querySelector("#sec-notes");
        if (notes) notes.innerHTML =
          (S.market === "bybit-perps"
            ? note("Bybit perps selected: the data layer reads Binance USDT-M first with automatic Bybit/OKX fallback when Binance is unreachable; the chip above names the venue that actually answered — per-venue pinning is not exposed by the public API layer.") : "") +
          note("Exact rolling change versus the price 1H / 4H / 24H ago (1m candles for 1H/4H; 24H paints first, 1H/4H fill in as coins scan). " +
            (S.capsState === "live" ? "Cap-weighting uses live market caps."
              : S.capsState === "stale" ? "Cap-weighting uses stale (last-good) market caps."
              : S.capsState === "loading" ? "Market caps loading — cap-weighting uses relative weights until they land."
              : "Market-cap feed unavailable — cap-weighting uses the map's relative weights.") +
            " Auto-refreshes every 60 seconds (paused while the tab is hidden). Click a sector for its coins." +
            (S.showEco ? "" : " Ecosystem sectors (Bitcoin/Solana) are hidden by default — toggle Ecosystems to show all " + sectorCount + "."));
      }

      function applyCaps() {
        if (!caps) return;
        memberData.forEach(ms => ms.forEach(m => {
          const v = mcapOf(caps, m.sym);
          if (v) m.mcap = v;
        }));
      }
      function saveSnapshot() {
        /* Never let a demo/stale/empty scan overwrite the last live
           snapshot — that poisoned cached majors on the next visit. */
        if (!S.lastUpdate || !memberData.size || S.demoShown ||
            S.tickerStale || !liveCount || !majors.length) return;
        const members = {};
        memberData.forEach((ms, name) => { members[name] = ms; });
        secSaveCache({ v: 1, t: S.tickerStale && S.priceUpdate ? S.priceUpdate : S.lastUpdate, market: S.market,
          demo: S.demoShown, source: S.source, capsLive: !!caps, totalMapped, liveCount,
          majors, members });
      }
      function paintCache(market) {
        const snap = secLoadCache(market);
        if (!snap) return false;
        memberData = new Map(Object.entries(snap.members)
          .map(([name, ms]) => [name, Array.isArray(ms) ? ms : []]));
        majors = Array.isArray(snap.majors) ? snap.majors : [];
        totalMapped = snap.totalMapped || 0;
        liveCount = snap.liveCount || 0;
        caps = null;
        S.capsState = "loading"; /* snapshot caps are not live caps */
        S.lastUpdate = snap.t;
        S.priceUpdate = snap.t;
        S.cacheAgeMs = Date.now() - snap.t;
        S.tickerStale = false;
        S.showingCache = true;
        S.demoShown = !!snap.demo;
        S.source = snap.source || (snap.demo ? "demo" : null);
        buildRows();
        renderData();
        updateChips();
        return true;
      }

      let resolveFirstPaint;
      const firstPaint = new Promise(r => { resolveFirstPaint = r; });
      async function update(opts) {
        opts = opts || {};
        if (S.scanning && !opts.force) return;
        const id = ++S.scanId;
        const market = S.market, mkt = apiMarketOf(market);
        const current = () => id === S.scanId && alive();
        S.scanning = true;
        S.progressDone = 0; S.progressTotal = 0;
        updateChips();
        const sectorData = window.FFT_SECTORS || [];
        totalMapped = sectorData.reduce((a, x) => a + x.coins.length, 0);
        /* Market caps (4 sequential CoinGecko pages) must not block
           first paint: fetch in parallel, fold in when they land. */
        mcaps().then(m => {
          if (!current()) return;
          caps = m;
          S.capsState = m ? (m.stale ? "stale" : "live") : "unavailable";
          applyCaps();
          if (rowsData.length) { buildRows(); renderData(); }
          updateChips();
          if (!S.scanning) saveSnapshot();
        }).catch(() => { if (current()) { S.capsState = "unavailable"; updateChips(); } });
        let tick = [];
        try { tick = await tickers(mkt, !!opts.force); } catch (e) { tick = []; }
        if (!current()) { resolveFirstPaint(); return; }
        if (!tick || !tick.length) {
          /* Fetch failed: keep cached majors/table, retry next cycle
             instead of wiping to empty sectors under a LIVE chip. */
          S.scanning = false;
          S.nextRefreshAt = Date.now() + 30000;
          updateChips(); resolveFirstPaint(); return;
        }
        /* Per-source flags: the global isDemo() flips on any concurrent
           call and made majors/table/banner disagree. */
        S.demoShown = tick.source === "demo";
        S.showingCache = false;
        S.tickerStale = !!(tick && tick.stale);
        S.priceUpdate = S.tickerStale && tick.ageMs
          ? Date.now() - tick.ageMs
          : (tick.fetchedAt || Date.now());
        S.source = tick.source || (S.demoShown ? "demo" : null);
        const tmap = new Map(tick.map(t => [t.symbol, t]));
        majors = ["BTC", "ETH", "BNB", "SOL", "XRP"]
          .filter(b => tmap.has(b + "USDT"))
          .map(b => ({ base: b, price: tmap.get(b + "USDT").lastPrice,
            h24: tmap.get(b + "USDT").priceChangePercent }));
        memberData = new Map(sectorData.map(sec => [sec.name,
          sec.coins.map(c => ({ base: c.s, sym: c.s + "USDT", w: c.w }))
            .filter(m => tmap.has(m.sym))
            .map(m => ({ ...m, price: tmap.get(m.sym).lastPrice,
              volume: +tmap.get(m.sym).quoteVolume || 0,
              h24: tmap.get(m.sym).priceChangePercent,
              h1: null, h4: null, mcap: mcapOf(caps, m.sym) }))]));
        liveCount = Array.from(memberData.values())
          .reduce((a, ms) => a + ms.length, 0);
        buildRows();
        renderData(); /* 24H table paints now; 1H/4H fill in below */
        updateChips();
        resolveFirstPaint();
        /* Exact rolling 1H/4H: one 1m series per coin. Concurrency
           12 -> 24 (HTTP/2 multiplexing; ~2 weight/coin stays well
           inside Binance IP limits at a 60s cadence). */
        const bySym = new Map();
        memberData.forEach(ms => ms.forEach(m => bySym.set(m.sym, m)));
        const mapped = Array.from(bySym.keys());
        S.progressTotal = mapped.length;
        updateChips();
        let lastPaint = 0;
        await scan(mapped, async sym => {
          if (!current()) return; /* unmounted / superseded: stop fetching */
          const { k } = await rollingSeries(sym, mkt, 4);
          if (id !== S.scanId) return;
          const m = bySym.get(sym);
          if (m) { m.h1 = rollingFromSeries(k, 1); m.h4 = rollingFromSeries(k, 4); }
        }, { concurrency: 24, onProgress: (d, t) => {
          if (id !== S.scanId) return;
          S.progressDone = d;
          updateChips();
          const now = Date.now();
          if (d < t && now - lastPaint > 450) {
            lastPaint = now;
            buildRows(); renderData(); /* progressive 1H/4H fill */
          }
        } });
        if (!current()) return;
        buildRows();
        S.scanning = false;
        S.lastUpdate = Date.now();
        if (!S.tickerStale) S.priceUpdate = S.lastUpdate;
        S.nextRefreshAt = S.lastUpdate + 60000;
        renderData();
        updateChips();
        saveSnapshot();
      }

      wireSeg(bar, "sec-market", v => {
        S.market = v; savePrefs();
        S.nextRefreshAt = 0;
        if (!paintCache(v)) {
          rowsData = []; memberData = new Map(); majors = []; liveCount = 0;
          S.lastUpdate = null; S.showingCache = false;
          /* keep previous market's table visible under progress bar */
          out.setAttribute("aria-busy", "true");
          updateChips();
        }
        update({ force: true });
      });
      wireSeg(bar, "sec-weight", v => { S.weighting = v; savePrefs(); renderData(); updateChips(); });
      wireSeg(bar, "sec-eco", v => { S.showEco = v === "show"; savePrefs(); renderData(); });
      if (filterSel) filterSel.onchange = () => {
        S.filter = filterSel.value; savePrefs(); renderData();
      };
      bar.querySelector("#sec-refresh").onclick = () => { clearAllCaches(); update({ force: true }); };

      paintCache(S.market); /* instant revisit paint, labeled cached */
      updateChips();
      const running = update();
      /* 1s ticker drives the countdown + 60s auto-refresh. every()
         skips hidden tabs and self-clears when unmounted; mount()
         clears it on remount — no leaked timers. */
      every(el, 1000, () => {
        updateNextChip();
        if (!S.scanning && S.nextRefreshAt && Date.now() >= S.nextRefreshAt) update();
      });
      await Promise.race([firstPaint, running]);
    }
  };

  /* ================================================================
     6. RSI SCREENER
     ================================================================ */
  async function klinesBuilt(symbol, tf, limit, market) {
    /* clock-built 10m (from 5m) and 8h (from 4h) */
    if (tf === "10m" || tf === "8h") {
      const base = tf === "10m" ? "5m" : "4h";
      const k = await K(symbol, base, limit * 2 + 4, market);
      const span = TF_MS[tf], out = [];
      k.forEach(c => {
        const bucket = Math.floor(c.time / span) * span;
        const last = out[out.length - 1];
        if (last && last.time === bucket) {
          last.high = Math.max(last.high, c.high); last.low = Math.min(last.low, c.low);
          last.close = c.close; last.volume += c.volume;
          last.takerBuy = fin(last.takerBuy) && fin(c.takerBuy)
            ? last.takerBuy + c.takerBuy : null;
        } else out.push({ ...c, time: bucket });
      });
      const built = out.slice(-limit);
      built.source = k.source; built.demo = k.source === "demo";
      return built;
    }
    return K(symbol, tf, limit, market);
  }
  const rsiScreenerTool = {
    id: "rsi-screener", name: "RSI Screener", noSymbol: true,
    tags: ["Overbought", "Oversold", "Market-cap filter"],
    desc: "Every USDT perpetual scanned for stretched RSI: live and closed-candle readings, 15m/1H/4H/1D columns side by side, overbought/oversold and market-cap filters.",
    related: ["rsi-checker", "sector-screener", "futures-screener", "trend-screener"],
    stats: [["All", "USDT perps scanned"], ["4", "Extra RSI columns"], ["2/5 min", "Auto-refresh"], ["14", "RSI period (Wilder)"]],
    guide: GUIDE("RSI measures momentum on a 0–100 scale. Above 70 is commonly called overbought, below 30 oversold — stretched, not automatically reversed. This screener checks the whole perpetual market on your timeframe and shows live (forming candle) and closed RSI side by side, so a print that only exists intra-candle is visible as such.",
      ["In strong trends RSI can stay extreme for a long time — extremes are location, not timing.",
       "Live RSI extreme but closed RSI not: the stretch has not confirmed yet.",
       "The most useful signals are often divergences and failures to reclaim 50.",
       "Combine with a level: stretched RSI into a graded zone is a different trade than stretched RSI in open space."],
      [["Which pairs are scanned?", "All USDT perpetuals on the selected market (spot available too), batched with a progress bar and cached between refreshes."],
       ["What are 10m and 8h?", "Clock-built timeframes aggregated from 5m and 4h candles respectively."],
       ...stdFaq("RSI Screener")]),
    async render(el, ctx) {
      const S = { tf: ctx.tf && TFS.includes(ctx.tf) ? ctx.tf : "1h", market: "futures",
        filter: "all", ob: 70, os: 30, mcapMin: 0, refreshMin: 5,
        sort: { key: "rsiLive", dir: -1 } };
      const { out, bar, alive } = mount(el, `
        ${ctlLabel("Market")}${segHtml("rs-market", [["futures", "USDT perps"], ["spot", "Spot"]], S.market)}
        ${ctlLabel("Timeframe")}${selectHtml("rs-tf", TFS.concat([["10m", "10m (built)"], ["8h", "8h (built)"]]), S.tf)}
        ${ctlLabel("Show")}${segHtml("rs-filter", [["all", "All"], ["ob", "Overbought"], ["os", "Oversold"], ["extreme", "Either extreme"]], S.filter)}
        <label class="small">OB ≥ <input type="number" id="rs-ob" value="70" style="width:58px"></label>
        <label class="small">OS ≤ <input type="number" id="rs-os" value="30" style="width:58px"></label>
        ${ctlLabel("Market cap")}${selectHtml("rs-mcap", [[0, "Any"], [1e7, "> $10M"], [1e8, "> $100M"], [1e9, "> $1B"]], 0)}
        ${ctlLabel("Auto-refresh")}${segHtml("rs-refresh", [[2, "2 min"], [5, "5 min"], [0, "Off"]], S.refreshMin)}
        <span class="small muted" id="rs-mcap-note"></span>`);
      wireSeg(bar, "rs-market", v => { S.market = v; update(); });
      bar.querySelector("#rs-tf").onchange = e => { S.tf = e.target.value; update(); };
      wireSeg(bar, "rs-filter", v => { S.filter = v; renderTable(); });
      bar.querySelector("#rs-ob").onchange = e => { S.ob = +e.target.value || 70; renderTable(); };
      bar.querySelector("#rs-os").onchange = e => { S.os = +e.target.value || 30; renderTable(); };
      bar.querySelector("#rs-mcap").onchange = e => { S.mcapMin = +e.target.value; renderTable(); };
      let timer = null;
      wireSeg(bar, "rs-refresh", v => {
        S.refreshMin = +v;
        if (timer) clearInterval(timer);
        if (S.refreshMin) timer = every(el, S.refreshMin * 60000, update);
      });
      let rowsData = [], caps = null, scanned = 0, dataMeta = null;
      async function update() {
        setLoading(out, `Scanning ${esc(S.market)} RSI (${esc(S.tf)})…`, "rs-prog");
        const [tick, capMap] = await Promise.all([tickers(S.market), mcaps()]);
        dataMeta = tick;
        if (!alive()) return;
        caps = capMap;
        const mcapSel = bar.querySelector("#rs-mcap");
        const mcapNote = bar.querySelector("#rs-mcap-note");
        if (!caps) {
          mcapSel.disabled = true;
          mcapNote.textContent = "Market-cap feed unavailable — filter disabled.";
        } else { mcapSel.disabled = false; mcapNote.textContent = ""; }
        const universeList = tick.filter(t => t.symbol.endsWith("USDT"))
          .sort((a, b) => b.quoteVolume - a.quoteVolume);
        scanned = universeList.length;
        const tmap = new Map(universeList.map(t => [t.symbol, t]));
        rowsData = (await scan(universeList.map(t => t.symbol), async sym => {
          const k = await klinesBuilt(sym, S.tf, 220, S.market);
          if (k.length < 30) return null;
          const c = closes(k);
          const rsiArr = ind.rsi(c, 14);
          return { symbol: sym, price: tmap.get(sym).lastPrice,
            ch24: tmap.get(sym).priceChangePercent, vol24: tmap.get(sym).quoteVolume,
            rsiLive: lastVal(rsiArr), rsiClosed: prevVal(rsiArr), source: k.source,
            mcap: mcapOf(caps, sym), closes: c.slice(-40),
            r15: null, r1h: null, r4h: null, r1d: null };
        }, { concurrency: 12, onProgress: (d, t) => setProgress(out, "rs-prog", d, t, "RSI scan") }))
          .filter(r => r && r.rsiLive !== null);
        if (!alive()) return;
        renderTable(true);
      }
      async function enrich(rows) {
        const need = rows.filter(r => r.r15 === null).slice(0, 80);
        if (!need.length) return;
        await scan(need, async r => {
          const [a, b, c, d] = await Promise.all(["15m", "1h", "4h", "1d"].map(tf =>
            K(r.symbol, tf, 220, S.market).then(k => prevVal(ind.rsi(closes(k), 14)))));
          r.r15 = a; r.r1h = b; r.r4h = c; r.r1d = d;
        }, { concurrency: 8 });
        if (alive()) renderTable(false);
      }
      function filtered() {
        let rows = rowsData.slice();
        if (S.mcapMin && caps) rows = rows.filter(r => (r.mcap || 0) >= S.mcapMin);
        if (S.filter === "ob") rows = rows.filter(r => r.rsiLive >= S.ob);
        else if (S.filter === "os") rows = rows.filter(r => r.rsiLive <= S.os);
        else if (S.filter === "extreme") rows = rows.filter(r => r.rsiLive >= S.ob || r.rsiLive <= S.os);
        return sortRows(rows, S.sort);
      }
      function renderTable(doEnrich) {
        if (!rowsData.length) { out.innerHTML = demoNote(dataMeta) + emptyState("No RSI data", "The scan returned no usable symbols."); return; }
        const rows = filtered();
        const shown = rows.slice(0, 80);
        const obCount = rowsData.filter(r => r.rsiLive >= S.ob).length;
        const osCount = rowsData.filter(r => r.rsiLive <= S.os).length;
        const cols = [
          { key: "symbol", label: "Symbol" }, { key: "price", label: "Price" },
          { key: "ch24", label: "24H" }, { key: "spark", label: "Trend" },
          { key: "rsiLive", label: "RSI forming" }, { key: "rsiClosed", label: "RSI closed (C)" },
          { key: "r15", label: "15m C" }, { key: "r1h", label: "1H C" },
          { key: "r4h", label: "4H C" }, { key: "r1d", label: "1D C" },
          { key: "mcap", label: "Market cap" }, { key: "state", label: "State" }];
        const rsiCell = v => v === null || v === undefined ? "<td>—</td>"
          : `<td class="${v >= S.ob ? "neg" : v <= S.os ? "pos" : ""}"><b>${v.toFixed(1)}</b></td>`;
        out.innerHTML = demoNote(dataMeta, rowsData) + `
        <div class="kpis">
          ${kpi("Overbought (≥" + S.ob + ")", obCount, "on " + esc(S.tf) + " live RSI")}
          ${kpi("Oversold (≤" + S.os + ")", osCount)}
          ${kpi("Pairs scanned", scanned.toLocaleString(), esc(S.market) + " USDT")}
          ${kpi("Showing", shown.length + " / " + rows.length, rows.length > 80 ? "top 80 by sort — filter to narrow" : "")}
        </div>
        <div class="tablewrap"><table><thead><tr>${sortableHead(cols, S.sort)}</tr></thead><tbody>
        ${shown.map((r, ri) => `<tr><td><b>${esc(r.symbol)}</b></td><td>${fmt(r.price)}</td>
          <td class="${cls(r.ch24)}">${pct(r.ch24)}</td>
          <td><canvas class="spark" id="rs-spark-${ri}"></canvas></td>
          ${rsiCell(r.rsiLive)}${rsiCell(r.rsiClosed)}${rsiCell(r.r15)}${rsiCell(r.r1h)}${rsiCell(r.r4h)}${rsiCell(r.r1d)}
          <td>${r.mcap ? usd(r.mcap) : "—"}</td>
          <td>${r.rsiLive >= S.ob ? "Overbought" : r.rsiLive <= S.os ? "Oversold" : r.rsiLive >= 50 ? "Bullish side" : "Bearish side"}</td></tr>`).join("")}
        </tbody></table></div>
        ${note("RSI 14, Wilder smoothing. Live = forming candle; C = last closed candle. 15m/1H/4H/1D columns are closed-candle reads, loaded for the rows shown.")}
        `;
        wireSort(out, S.sort, () => renderTable(true));
        shown.forEach((r, ri) => {
          const cv = out.querySelector("#rs-spark-" + ri);
          if (cv) CH.sparkline(cv, r.closes, r.ch24 >= 0 ? "#16c784" : "#ea3943");
        });
        if (doEnrich) enrich(shown);
      }
      await update();
      timer = every(el, S.refreshMin * 60000, update);
    }
  };

  /* ================================================================
     7. FUTURES SCREENER
     ================================================================ */
  const futuresScreenerTool = {
    id: "futures-screener", name: "Futures Screener", noSymbol: true, noTf: true,
    tags: ["Funding", "Open interest", "Rolling change"],
    desc: "Every USDT-M perpetual in one sortable table: exact rolling 1H/4H/12H/24H change, funding rate, open interest, volume and market cap.",
    related: ["rsi-screener", "sector-screener", "trend-screener", "order-flow"],
    stats: [["All", "USDT-M perps"], ["4", "Rolling windows"], ["Exact", "Rolling change"], ["2/5 min", "Auto-refresh"]],
    guide: GUIDE("Funding shows which side pays to hold leverage; open interest shows how much leverage is in the market. Extreme funding with rising OI means crowded positioning. Rolling changes are exact — versus the price precisely 1H / 4H / 12H / 24H ago, not since midnight or the top of the hour.",
      ["Very positive funding = crowded longs paying shorts; squeezes cut both ways.",
       "Price up + OI up = new money; price up + OI down = short covering.",
       "Check the extremes first, then verify with order flow before acting.",
       "Funding tagged /4h or /1h settles more often than the standard 8h — annualize before comparing."],
      [["What does funding mean?", "A periodic payment between longs and shorts that keeps the perpetual price near spot. Positive: longs pay shorts."],
       ["Why is market cap sometimes blank?", "The market-cap feed is optional; when unavailable the column shows — and the $50M filter is disabled rather than guessed."],
       ...stdFaq("Futures Screener")]),
    async render(el, ctx) {
      const S = { search: "", mcapMin50: false, refreshMin: 5, sort: { key: "vol24", dir: -1 } };
      const { out, bar, alive } = mount(el, `
        <input type="text" id="fs-search" placeholder="Search symbol…" style="width:170px">
        <label class="small"><input type="checkbox" id="fs-mcap50"> Market cap ≥ $50M</label>
        ${ctlLabel("Auto-refresh")}${segHtml("fs-refresh", [[2, "2 min"], [5, "5 min"], [0, "Off"]], S.refreshMin)}
        <span class="small muted" id="fs-mcap-note"></span>`);
      bar.querySelector("#fs-search").oninput = e => { S.search = e.target.value.trim().toUpperCase(); renderTable(); };
      bar.querySelector("#fs-mcap50").onchange = e => { S.mcapMin50 = e.target.checked; renderTable(); };
      let timer = null;
      wireSeg(bar, "fs-refresh", v => {
        S.refreshMin = +v;
        if (timer) clearInterval(timer);
        if (S.refreshMin) timer = every(el, S.refreshMin * 60000, update);
      });
      let rowsData = [], caps = null, dataMeta = null;
      async function update() {
        setLoading(out, `Loading all USDT-M perpetuals…`, "fs-prog");
        const [tick, meta, capMap] = await Promise.all([tickers("futures"), futuresMeta(), mcaps()]);
        dataMeta = [tick, meta];
        if (!alive()) return;
        caps = capMap;
        const mcapBox = bar.querySelector("#fs-mcap50");
        const mcapNote = bar.querySelector("#fs-mcap-note");
        if (!caps) { mcapBox.disabled = true; mcapNote.textContent = "Market-cap feed unavailable — $50M filter disabled."; }
        else { mcapBox.disabled = false; mcapNote.textContent = ""; }
        const mmap = new Map(meta.map(m => [m.symbol, m]));
        const perps = tick.filter(t => t.symbol.endsWith("USDT") && mmap.has(t.symbol));
        const list = perps.length ? perps : tick.filter(t => t.symbol.endsWith("USDT"));
        rowsData = (await scan(list, async t => {
          const m = mmap.get(t.symbol) || {};
          const [{ k }, oiInfo] = await Promise.all([
            rollingSeries(t.symbol, "futures", 24), openInterestInfo(t.symbol)]);
          const oi = oiInfo.demo ? null : oiInfo.value;
          return { symbol: t.symbol, price: t.lastPrice, vol24: t.quoteVolume,
            h1: rollingFromSeries(k, 1), h4: rollingFromSeries(k, 4),
            h12: rollingFromSeries(k, 12), h24: rollingFromSeries(k, 24) ?? t.priceChangePercent,
            funding: fin(m.lastFundingRate) ? +m.lastFundingRate * 100 : null,
            fundingHrs: fin(m.fundingIntervalHours) ? +m.fundingIntervalHours : null,
            source: k.source, oiDemo: oiInfo.demo,
            nextFunding: m.nextFundingTime ? +m.nextFundingTime : null,
            oiUsd: oi === null ? null : oi * t.lastPrice,
            mcap: mcapOf(caps, t.symbol) };
        }, { concurrency: 10, onProgress: (d, t) => setProgress(out, "fs-prog", d, t, "Perps loaded") }))
          .filter(Boolean);
        if (!alive()) return;
        renderTable();
      }
      function renderTable() {
        if (!rowsData.length) { out.innerHTML = demoNote(dataMeta) + emptyState("No futures data", "The perpetuals feed returned nothing usable."); return; }
        let rows = rowsData.slice();
        if (S.search) rows = rows.filter(r => r.symbol.includes(S.search));
        if (S.mcapMin50 && caps) rows = rows.filter(r => (r.mcap || 0) >= 5e7);
        rows = sortRows(rows, S.sort);
        const shown = rows.slice(0, 150);
        const fundSorted = rowsData.filter(r => r.funding !== null).sort((a, b) => b.funding - a.funding);
        const totalOi = rowsData.reduce((a, r) => a + (r.oiUsd || 0), 0);
        const cols = [
          { key: "symbol", label: "Symbol" }, { key: "price", label: "Price" },
          { key: "h1", label: "1H" }, { key: "h4", label: "4H" }, { key: "h12", label: "12H" },
          { key: "h24", label: "24H" }, { key: "funding", label: "Funding" },
          { key: "oiUsd", label: "Open interest" }, { key: "vol24", label: "24H volume" },
          { key: "mcap", label: "Market cap" }];
        out.innerHTML = demoNote(dataMeta, rowsData) + `
        <div class="kpis">
          ${kpi("Perpetuals", rowsData.length.toLocaleString(), "USDT-M")}
          ${kpi("Total open interest", usd(totalOi))}
          ${kpi("Highest funding", fundSorted.length ? esc(fundSorted[0].symbol) : "—",
            fundSorted.length ? fundSorted[0].funding.toFixed(4) + "%" +
              (fundSorted[0].fundingHrs ? " /" + fundSorted[0].fundingHrs + "h" : " (interval n/a)") : "")}
          ${kpi("Lowest funding", fundSorted.length ? esc(fundSorted[fundSorted.length - 1].symbol) : "—",
            fundSorted.length ? fundSorted[fundSorted.length - 1].funding.toFixed(4) + "%" : "")}
          ${kpi("Showing", shown.length + " / " + rows.length)}
        </div>
        <div class="tablewrap"><table><thead><tr>${sortableHead(cols, S.sort)}</tr></thead><tbody>
        ${shown.map(r => `<tr><td><b>${esc(r.symbol)}</b></td><td>${fmt(r.price)}</td>
          <td class="${cls(r.h1)}">${pct(r.h1)}</td><td class="${cls(r.h4)}">${pct(r.h4)}</td>
          <td class="${cls(r.h12)}">${pct(r.h12)}</td><td class="${cls(r.h24)}">${pct(r.h24)}</td>
          <td class="${r.funding === null ? "" : r.funding > 0.05 ? "neg" : r.funding < -0.05 ? "pos" : ""}">
            ${r.funding === null ? "—" : r.funding.toFixed(4) + "%"}${r.fundingHrs && r.fundingHrs !== 8 ? ` <span class="tag">/${r.fundingHrs}h</span>` : r.funding !== null && !r.fundingHrs ? ` <span class="tag" title="Venue did not publish the funding interval">interval n/a</span>` : ""}</td>
          <td>${usd(r.oiUsd)}</td><td>${usd(r.vol24)}</td><td>${r.mcap ? usd(r.mcap) : "—"}</td></tr>`).join("")}
        </tbody></table></div>
        ${note("Rolling change versus the price 1H/4H/12H/24H ago (candle-boundary read). Funding interval is taken from venue data and tagged when it is not 8h; 'interval n/a' means the venue did not publish it — 8h is never assumed. Click headers to sort.")}
        `;
        wireSort(out, S.sort, renderTable);
      }
      await update();
      timer = every(el, S.refreshMin * 60000, update);
    }
  };

  /* ================================================================
     8. TREND SCREENER
     ================================================================ */
  const trendScreenerTool = {
    id: "trend-screener", name: "Trend Screener", noSymbol: true,
    tags: ["EMA 200", "OBV", "By sector"],
    desc: "Price versus EMA and OBV versus its EMA on 1,000 candles, TradingView-seeded, grouped and filterable by sector — with live flip warnings.",
    related: ["sector-screener", "rsi-screener", "confluence-dashboard", "futures-screener"],
    stats: [["1,000", "Candles per EMA"], ["10–300", "EMA period range"], ["26", "Sectors"], ["Closed", "Candle reads + live flip"]],
    guide: GUIDE("This screener asks two questions per coin: is price above its long EMA (closed candle), and is on-balance volume above its own EMA? Coins answering yes to both have trend and participation aligned. EMAs use TradingView SMA seeding on 1,000 candles, so the line matches what you see on your chart.",
      ["Both green is the cleanest long-side hunting ground; both red the opposite.",
       "Price trending without OBV confirmation often means a thin, fragile move.",
       "A live flip warning (→) means the forming candle would change the closed-candle read if it closed now.",
       "Use it to build a watchlist, then find entries at levels — not in the middle of nowhere."],
      [["Which EMA?", "EMA 200 by default (adjustable 10–300) on the selected timeframe for price; EMA 21 on OBV."],
       ["Does it match TradingView?", "EMA seeding follows TradingView's convention (SMA of the first period), computed on 1,000 candles."],
       ...stdFaq("Trend Screener")]),
    async render(el, ctx) {
      const sectorNames = (window.FFT_SECTORS || []).map(s => s.name);
      const S = { tf: ctx.tf && TFS.includes(ctx.tf) ? ctx.tf : "4h", market: "futures",
        emaPeriod: 200, sector: "all", group: false, sort: { key: "score", dir: -1 } };
      const { out, bar, alive } = mount(el, `
        ${ctlLabel("Market")}${segHtml("ts-market", [["futures", "USDT perps"], ["spot", "Spot"]], S.market)}
        ${ctlLabel("Timeframe")}${selectHtml("ts-tf", TFS, S.tf)}
        <label class="small">EMA period <input type="number" id="ts-ema" value="200" min="10" max="300" style="width:64px"></label>
        ${ctlLabel("Sector")}${selectHtml("ts-sector", [["all", "All sectors"]].concat(sectorNames.map(n => [n, n])), S.sector)}
        <label class="small"><input type="checkbox" id="ts-group"> Group by sector</label>`);
      wireSeg(bar, "ts-market", v => { S.market = v; update(); });
      bar.querySelector("#ts-tf").onchange = e => { S.tf = e.target.value; update(); };
      bar.querySelector("#ts-ema").onchange = e => {
        S.emaPeriod = Math.max(10, Math.min(300, +e.target.value || 200)); update();
      };
      bar.querySelector("#ts-sector").onchange = e => { S.sector = e.target.value; renderTable(); };
      bar.querySelector("#ts-group").onchange = e => { S.group = e.target.checked; renderTable(); };
      const sectorOf = sym => {
        const base = sym.replace(/USDT$/, "");
        const sec = (window.FFT_SECTORS || []).find(s => s.coins.some(c => c.s === base));
        return sec ? sec.name : "Unmapped";
      };
      let rowsData = [], dataMeta = null;
      async function update() {
        setLoading(out, `Scanning trends (${esc(S.tf)}, EMA ${S.emaPeriod}, 1,000 candles)…`, "ts-prog");
        const tick = await tickers(S.market);
        dataMeta = tick;
        if (!alive()) return;
        const list = tick.filter(t => t.symbol.endsWith("USDT"))
          .sort((a, b) => b.quoteVolume - a.quoteVolume);
        const tmap = new Map(list.map(t => [t.symbol, t]));
        rowsData = (await scan(list.map(t => t.symbol), async sym => {
          const k = await K(sym, S.tf, 1000, S.market);
          if (k.length < S.emaPeriod + 30) return null;
          const closed = k.slice(0, -1), c = closes(closed);
          const emaArr = ind.ema(c, S.emaPeriod);
          const ema = lastVal(emaArr), price = c[c.length - 1];
          const livePrice = k[k.length - 1].close;
          const obvArr = ind.obv(closed), obvEma = lastVal(ind.ema(obvArr, 21));
          const trend = price > ema, vol = obvArr[obvArr.length - 1] > obvEma;
          const liveTrend = livePrice > ema;
          let barsSince = 0;
          for (let i = c.length - 1; i > 0; i--) {
            if (!fin(emaArr[i])) break;
            if ((c[i] > emaArr[i]) !== trend) break;
            barsSince++;
          }
          return { symbol: sym, sector: sectorOf(sym), price: tmap.get(sym).lastPrice,
            ch24: tmap.get(sym).priceChangePercent, trend, vol,
            flip: liveTrend !== trend ? liveTrend : null,
            dist: (price / ema - 1) * 100, barsSince,
            score: (trend ? 1 : 0) + (vol ? 1 : 0), closes: c.slice(-40), source: k.source };
        }, { concurrency: 10, onProgress: (d, t) => setProgress(out, "ts-prog", d, t, "Trend scan") }))
          .filter(Boolean);
        if (!alive()) return;
        renderTable();
      }
      function renderTable() {
        if (!rowsData.length) { out.innerHTML = demoNote(dataMeta) + emptyState("No trend data", "The scan returned no usable symbols."); return; }
        let rows = S.sector === "all" ? rowsData.slice() : rowsData.filter(r => r.sector === S.sector);
        rows = sortRows(rows, S.sort);
        const shown = rows.slice(0, 150);
        const up = rowsData.filter(r => r.trend && r.vol).length;
        const down = rowsData.filter(r => !r.trend && !r.vol).length;
        const above = rowsData.filter(r => r.trend).length;
        const cols = [
          { key: "symbol", label: "Symbol" }, { key: "sector", label: "Sector" },
          { key: "price", label: "Price" }, { key: "ch24", label: "24H" },
          { key: "spark", label: "Trend" }, { key: "dist", label: "Price vs EMA" + S.emaPeriod },
          { key: "barsSince", label: "Bars since cross" }, { key: "vol", label: "OBV trend" },
          { key: "score", label: "Alignment" }];
        const rowHtml = (r, ri) => `<tr><td><b>${esc(r.symbol)}</b></td><td style="text-align:left">${esc(r.sector)}</td>
          <td>${fmt(r.price)}</td><td class="${cls(r.ch24)}">${pct(r.ch24)}</td>
          <td><canvas class="spark" data-spark="${ri}"></canvas></td>
          <td class="${cls(r.dist)}">${pct(r.dist)}${r.flip !== null ? ` <span class="tag" style="color:${AMBER}" title="Forming candle would flip the read">→ ${r.flip ? "above" : "below"}</span>` : ""}</td>
          <td>${r.barsSince}</td>
          <td class="${cls(r.vol ? 1 : -1)}">${r.vol ? "Rising" : "Falling"}</td>
          <td>${r.trend && r.vol ? `<span class="pos">▲ Aligned up</span>` : !r.trend && !r.vol ? `<span class="neg">▼ Aligned down</span>` : "Mixed"} (${r.score}/2)</td></tr>`;
        let body = "";
        if (S.group) {
          const groups = new Map();
          shown.forEach((r, ri) => {
            if (!groups.has(r.sector)) groups.set(r.sector, []);
            groups.get(r.sector).push([r, ri]);
          });
          body = Array.from(groups.entries()).map(([name, items]) =>
            `<tr><td colspan="10" style="text-align:left;background:rgba(34,211,238,.07)"><b>${esc(name)}</b>
              <span class="muted small">${items.filter(([r]) => r.trend).length}/${items.length} above EMA</span></td></tr>` +
            items.map(([r, ri]) => rowHtml(r, ri)).join("")).join("");
        } else body = shown.map(rowHtml).join("");
        out.innerHTML = demoNote(dataMeta, rowsData) + `
        <div class="kpis">
          ${kpi("Both aligned up", up)}${kpi("Both aligned down", down)}
          ${kpi("Mixed", rowsData.length - up - down)}
          ${kpi("Above EMA " + S.emaPeriod, above + " / " + rowsData.length,
            rowsData.length ? (above / rowsData.length * 100).toFixed(0) + "% breadth on " + esc(S.tf) : "")}
        </div>
        <div class="tablewrap"><table><thead><tr>${sortableHead(cols, S.sort)}</tr></thead>
        <tbody>${body}</tbody></table></div>
        ${note("Closed-candle reads on 1,000 candles; → marks a live flip in progress. Showing " + shown.length + " of " + rows.length + ".")}
        `;
        wireSort(out, S.sort, renderTable);
        shown.forEach((r, ri) => {
          const cv = out.querySelector(`[data-spark="${ri}"]`);
          if (cv) CH.sparkline(cv, r.closes, r.trend ? "#16c784" : "#ea3943");
        });
      }
      await update();
      every(el, 300000, update);
    }
  };

  /* ---------------- FFT Signals engine (shared) ---------------- */
  const SIGNAL_MODES = {
    scalp: { label: "Scalp", tf: "15m", zoneTf: "15m", confMin: 12 },
    day: { label: "Day", tf: "1h", zoneTf: "4h", confMin: 13 },
    swing: { label: "Swing", tf: "4h", zoneTf: "1d", confMin: 13 }
  };
  async function buildSignal(symbol, market, mode) {
    const conf = SIGNAL_MODES[mode] || SIGNAL_MODES.day;
    const [confl, z, k] = await Promise.all([
      confluence(symbol, market), buildZones(symbol, market, conf.zoneTf),
      K(symbol, conf.tf, 320, market)
    ]);
    const price = z.price, atr = z.atr;
    const c = closes(k);
    const rsiArr = ind.rsi(c, 14);
    const cb = ind.cipherB(k);
    const divRsi = divergence(k, rsiArr);
    const divWt = divergence(k, cb.wt1);
    const reasons = [];
    let longVotes = 0, shortVotes = 0;
    confl.rows.forEach(r => { longVotes += r.sub; shortVotes += (r.subAvail || 4) - r.sub; });
    if (divRsi.bull || divWt.bull) { longVotes += 2; reasons.push("Bullish " + (divRsi.bull ? "RSI" : "WaveTrend") + " divergence"); }
    if (divRsi.bear || divWt.bear) { shortVotes += 2; reasons.push("Bearish " + (divRsi.bear ? "RSI" : "WaveTrend") + " divergence"); }
    const avail = confl.available || 20;
    const long = avail >= 12 && confl.score / avail >= conf.confMin / 20 && longVotes > shortVotes;
    const short = avail >= 12 && confl.score / avail <= 1 - conf.confMin / 20 && shortVotes > longVotes;
    const base = { mode, tf: conf.tf, zoneTf: conf.zoneTf, price, atr,
      score: confl.score, available: avail, longVotes, shortVotes, reasons, zones: z.zones, klines: k,
      demo: [confl, z, k].some(isDemoResult),
      source: [confl, z, k].some(isDemoResult) ? "demo" : k.source };
    if (!fin(price) || price <= 0 || !fin(atr))
      return { ...base, trade: false, noTrade: "No usable price/candle data for this symbol right now — no idea is better than a fabricated one." };
    if (!long && !short) {
      return { ...base, trade: false,
        noTrade: `Confluence is ${confl.score}/${avail} — structure does not agree strongly enough for a ${conf.label.toLowerCase()} idea. Waiting is a position.` };
    }
    const dir = long ? 1 : -1;
    const entryZone = z.zones.find(x => x.type === (long ? "Support" : "Resistance"));
    if (!entryZone) return { ...base, trade: false, noTrade: "No graded " + (long ? "support" : "resistance") + " zone to lean on." };
    const nearPrice = Math.abs(entryZone.price / price - 1) * price <= atr * 0.6;
    const entry = nearPrice ? price : entryZone.price;
    const entryType = nearPrice ? "Market (price at zone)" : "Limit at zone";
    /* stop beyond the swing that formed the zone, capped near 1 ATR */
    const swing = lastSwing(k, 2.5);
    let stop = long ? Math.min(entryZone.from, swing.low) - atr * 0.15
                    : Math.max(entryZone.to, swing.high) + atr * 0.15;
    if (Math.abs(entry - stop) > atr * 1.6) stop = entry - dir * atr * 1.2;
    if (Math.abs(entry - stop) < atr * 0.35) stop = entry - dir * atr * 0.6;
    const risk = Math.abs(entry - stop);
    const opposing = z.zones.filter(x => long ? x.price > entry : x.price < entry)
      .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
    const nearestOpp = opposing[0];
    const roomR = nearestOpp ? Math.abs(nearestOpp.price - entry) / risk : null;
    if (roomR !== null && roomR < 1) {
      return { ...base, trade: false, direction: long ? "Long" : "Short", entry, stop,
        noTrade: `No trade: the nearest opposing zone (${fmt(nearestOpp.price)}, grade ${nearestOpp.grade}) is only ${roomR.toFixed(2)}R away — under the 1R minimum room rule.` };
    }
    const targets = opposing.slice(0, 3).map(x => ({ price: x.price, grade: x.grade,
      r: Math.abs(x.price - entry) / risk }));
    while (targets.length < 3) {
      const mult = [1.5, 2.5, 4][targets.length];
      targets.push({ price: entry + dir * risk * mult, grade: "—", r: mult, projected: true });
    }
    return { ...base, trade: true, direction: long ? "Long" : "Short", entry, entryType,
      entryZone, stop, risk, targets, roomR,
      rr: targets[0].r,
      invalidation: long ? "4H close below " + fmt(stop) : "4H close above " + fmt(stop) };
  }

  /* ================================================================
     9. CONFLUENCE ZONES
     ================================================================ */
  const confluenceZonesTool = {
    id: "confluence-zones", name: "Confluence Zones",
    tags: ["Graded A–C", "Support / Resistance"],
    desc: "Support and resistance where volume profile, anchored VWAPs, Fibonacci, EMAs, market structure and round numbers stack — clustered into bands and graded A to C.",
    related: ["volume-profile", "anchored-vwap", "fibonacci", "signals"],
    stats: [["A–C", "Zone grades"], ["6", "Level families"], ["0.15%", "Cluster tolerance"], ["Live", "Price ladder"]],
    guide: GUIDE("A single line is a guess; a stack of independent levels in the same place is a zone worth planning around. Six families — volume profile (incl. naked POCs), anchored VWAPs, Fibonacci golden pockets, EMAs, swing structure and round numbers — are clustered within 0.15% / 0.3 ATR and graded by family count and weight.",
      ["Grade A zones have four or more independent families agreeing — plan around those first.",
       "A zone is a band, not a tick: entries, stops and targets should respect its width plus ATR.",
       "Touches count 4H candles that wicked into the band and closed away — repeated respect raises confidence.",
       "Click any zone for its sources, touches and resting liquidity inside the band."],
      [["How is grading done?", "By weighted family agreement: VP and structure weigh most, round numbers least. A = 4+ families or weight ≥7, B = 2+ families, else C."],
       ...stdFaq("Confluence Zones")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", tf: ctx.tf && TFS.includes(ctx.tf) ? ctx.tf : "4h",
        market: ctx.market || "futures", selected: null };
      const symId = uid("cz-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Timeframe")}${selectHtml("cz-tf", TFS, S.tf)}
        ${ctlLabel("Market")}${segHtml("cz-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; S.selected = null; update(); });
      bar.querySelector("#cz-tf").onchange = e => { S.tf = e.target.value; update(); };
      bar.querySelector("#cz-market").onchange = () => {};
      wireSeg(bar, "cz-market", v => { S.market = v; update(); });
      async function update() {
        setLoading(out, `Mapping confluence zones…`);
        const [z, agg] = await Promise.all([
          buildZones(S.symbol, S.market, S.tf), aggregatedBook(S.symbol)]);
        if (!alive()) return;
        const restingIn = zone => {
          const levels = agg.bids.concat(agg.asks).filter(([p]) => p >= zone.from && p <= zone.to);
          return levels.reduce((a, [, q]) => a + q, 0);
        };
        const gradeColor = g => g === "A" ? AMBER : g === "B" ? ACCENT : "var(--muted,#93a5c0)";
        const near = z.zones.slice(0, 10);
        const resistance = z.zones.filter(x => x.type === "Resistance").sort((a, b) => a.price - b.price).slice(0, 5).reverse();
        const support = z.zones.filter(x => x.type === "Support").sort((a, b) => b.price - a.price).slice(0, 5);
        const ladderRow = x => `<div data-zone="${x.price}" style="cursor:pointer;display:flex;gap:10px;align-items:center;padding:7px 10px;border:1px solid var(--line,#1b2942);border-radius:9px;margin:5px 0">
          <span class="tag" style="color:${gradeColor(x.grade)};font-weight:800">${x.grade}</span>
          <b style="font-family:var(--font-mono,monospace)">${fmt(x.price)}</b>
          <span class="small muted">${esc(x.families.join(" + "))}</span>
          <span class="small ${cls(x.dist)}" style="margin-left:auto">${pct(x.dist)}</span></div>`;
        const sel = S.selected !== null ? z.zones.find(x => Math.abs(x.price - S.selected) < 1e-9) : near[0];
        out.innerHTML = demoNote(z, agg) + `
        <div class="kpis">
          ${kpi("Price", fmt(z.price))}
          ${kpi("ATR (" + esc(S.tf) + ")", fmt(z.atr), pct(z.atr / z.price * 100) + " of price")}
          ${kpi("Grade A zones", z.zones.filter(x => x.grade === "A").length)}
          ${kpi("Nearest zone", near[0] ? fmt(near[0].price) + " (" + near[0].grade + ")" : "—",
            near[0] ? near[0].type + " · " + pct(near[0].dist) : "")}
        </div>
        <div class="cols">
          <div>${chartWrap("Price with graded zone bands", "cz-chart", "tall")}</div>
          <div>
            <h3 style="margin-bottom:6px">Resistance above</h3>
            ${resistance.length ? resistance.map(ladderRow).join("") : note("No resistance zone mapped above price.")}
            <div style="text-align:center;padding:9px;border:1px solid ${AMBER};border-radius:9px;margin:8px 0">
              <b style="font-family:var(--font-mono,monospace);font-size:18px">${fmt(z.price)}</b>
              <span class="small muted"> ${esc(S.market)} price${z.demo ? " (simulated)" : ""}</span></div>
            <h3 style="margin:6px 0">Support below</h3>
            ${support.length ? support.map(ladderRow).join("") : note("No support zone mapped below price.")}
            ${sel ? `<div class="panel" style="margin-top:14px;padding:16px">
              <h3>Zone detail — <span style="color:${gradeColor(sel.grade)}">Grade ${sel.grade}</span> ${esc(sel.type)}</h3>
              <p class="small" style="margin-top:8px"><b>Band:</b> ${fmt(sel.from)} – ${fmt(sel.to)} ·
                <b>Distance:</b> ${pct(sel.dist)} · <b>4H touches:</b> ${sel.touches} ·
                <b>Resting in band (spot book):</b> ${fmt(restingIn(sel), 3)} units${agg.fallback ? " (single-venue spot fallback)" : " (aggregated spot venues)"}${agg.crossed ? " · crossed tops" : agg.locked ? " · locked" : ""}</p>
              <p class="small muted" style="margin-top:6px"><b>Sources:</b> ${esc(sel.srcs.join(" · "))}</p>
              <p class="small muted"><b>Families:</b> ${esc(sel.families.join(", "))} · weight ${sel.weight.toFixed(1)}</p>
            </div>` : ""}
          </div>
        </div>
        <h3 style="margin:18px 0 8px">All zones by distance</h3>
        ${table(["Zone", "Band", "Type", "Distance", "Grade", "Touches", "Sources"],
          z.zones.map(x => `<tr data-zone="${x.price}" style="cursor:pointer">
            <td><b>${fmt(x.price)}</b></td><td>${fmt(x.from)} – ${fmt(x.to)}</td>
            <td class="${x.type === "Support" ? "pos" : "neg"}">${x.type}</td>
            <td class="${cls(x.dist)}">${pct(x.dist)}</td>
            <td><b style="color:${gradeColor(x.grade)}">${x.grade}</b></td><td>${x.touches}</td>
            <td style="text-align:left;white-space:normal">${esc(x.srcs.join(" · "))}</td></tr>`))}
        `;
        out.querySelectorAll("[data-zone]").forEach(node => node.onclick = () => {
          S.selected = +node.dataset.zone; update();
        });
        drawCandles(out.querySelector("#cz-chart"), z.klines.slice(-160),
          [{ data: ind.ema(closes(z.klines), 50), color: "#a78bfa", label: "EMA 50" },
           { data: ind.ema(closes(z.klines), 200), color: "#64769a", label: "EMA 200" }],
          { height: 460, window: 160,
            zones: near.slice(0, 8).map(x => ({ from: x.from, to: x.to,
              color: x.grade === "A" ? "rgba(245,181,68,.16)" : x.type === "Support" ? "rgba(22,199,132,.12)" : "rgba(234,57,67,.12)",
              label: x.grade + " " + CH.fmtPrice(x.price),
              labelColor: x.grade === "A" ? "#f5b544" : x.type === "Support" ? "#16c784" : "#ea3943" })) });
      }
      await update();
      every(el, 120000, update);
    }
  };

  /* ================================================================
     10. ANCHORED VWAP
     ================================================================ */
  const anchoredVwapTool = {
    id: "anchored-vwap", name: "Anchored VWAP", noTf: true,
    tags: ["Developing", "Previous", "6 anchors"],
    desc: "Volume-weighted average price anchored to calendar period starts — daily, weekly, monthly, quarterly, 6-month and yearly — developing and previous, with distance from price.",
    related: ["volume-profile", "confluence-zones", "confluence-dashboard", "coin-report"],
    stats: [["6", "Calendar anchors"], ["2", "Values per anchor"], ["Exact", "Σ typical×vol / Σ vol"], ["Live", "Price + distance"]],
    guide: GUIDE("VWAP is the average price weighted by volume — roughly where the average participant is positioned. Anchoring it to a calendar period start (day, week, month, quarter, half-year, year) shows who is winning that auction. Previous-period VWAPs are finished levels the market often defends.",
      ["Above the daily VWAP, intraday buyers are on average in profit; losing it flips the intraday bias.",
       "Weekly and monthly VWAPs are swing-level lines in the sand.",
       "Distance stretched several ATRs from VWAP often mean-reverts — location matters more than direction.",
       "Previous-period VWAP acting as support/resistance on first retest is a classic institutional tell."],
      [["How are anchors chosen?", "True calendar starts in UTC: midnight, Monday, the 1st, quarter, half-year and Jan 1. Source candles: daily←5m, weekly←15m, monthly←1h, quarterly←4h, 6M/yearly←1d."],
       ...stdFaq("Anchored VWAP")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", market: ctx.market || "futures" };
      const symId = uid("av-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Market")}${segHtml("av-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "av-market", v => { S.market = v; update(); });
      async function update() {
        setLoading(out, `Calculating anchored VWAPs…`);
        const periods = [["D", "Daily"], ["W", "Weekly"], ["M", "Monthly"], ["Q", "Quarterly"], ["6M", "6-month"], ["Y", "Yearly"]];
        const [vwaps, tick, k] = await Promise.all([
          anchoredVwapSet(S.symbol, S.market, periods.map(p => p[0])),
          ticker(S.symbol, S.market), K(S.symbol, "4h", 240, S.market)
        ]);
        if (!alive()) return;
        const price = pickPrice(tick && tick.lastPrice, k.length ? k[k.length - 1].close : null);
        const rows = periods.map(([p, name]) => {
          const v = vwaps[p];
          return { p, name, ...v,
            dist: v.value ? (price / v.value - 1) * 100 : null,
            prevDist: v.prevValue ? (price / v.prevValue - 1) * 100 : null };
        });
        const bullCount = rows.filter(r => r.dist > 0).length;
        out.innerHTML = demoNote(vwaps, tick, k) + `
        <div class="kpis">
          ${kpi("Price", fmt(price), pct(tick && tick.priceChangePercent) + " 24H")}
          ${kpi("Above VWAP anchors", bullCount + " / 6", bullCount >= 5 ? "broad bullish bias" : bullCount <= 1 ? "broad bearish bias" : "mixed by horizon")}
          ${rows.slice(0, 3).map(r => kpi(r.name + " VWAP", fmt(r.value), pct(r.dist) + " away")).join("")}
        </div>
        ${chartWrap("Price (4h) with developing VWAP levels", "av-chart", "tall")}
        <div style="height:14px"></div>
        ${table(["Anchor", "Developing VWAP", "Distance", "Bias", "Previous VWAP", "Prev distance", "Source"],
          rows.map(r => `<tr><td><b>${r.name}</b></td><td>${fmt(r.value)}</td>
            <td class="${cls(r.dist)}">${pct(r.dist)}</td>
            <td class="${cls(r.dist)}">${r.dist === null ? "—" : r.dist >= 0 ? "Above — bullish" : "Below — bearish"}</td>
            <td>${fmt(r.prevValue)}</td><td class="${cls(r.prevDist)}">${pct(r.prevDist)}</td>
            <td>${r.bars} × ${esc(r.tf)} candles</td></tr>`))}
        ${note("Anchors are calendar starts (UTC). Developing = current period so far; previous = the finished prior period.")}
        `;
        const colors = { D: "#22d3ee", W: "#f5b544", M: "#a78bfa", Q: "#16c784", "6M": "#38bdf8", Y: "#ea3943" };
        drawCandles(out.querySelector("#av-chart"), k, [],
          { height: 440, window: 180, hlines: rows.flatMap(r => [
            fin(r.value) ? { value: r.value, color: colors[r.p], label: r.p + " VWAP " + CH.fmtPrice(r.value), dash: false } : null,
            fin(r.prevValue) ? { value: r.prevValue, color: colors[r.p], label: "Prev " + r.p + " " + CH.fmtPrice(r.prevValue) } : null
          ]).filter(Boolean) });
      }
      await update();
      every(el, 60000, update);
    }
  };

  /* ================================================================
     11. FIBONACCI LEVELS
     ================================================================ */
  const fibonacciTool = {
    id: "fibonacci", name: "Fibonacci Levels",
    tags: ["Golden pocket", "14 timeframes", "Clusters"],
    desc: "Automatic 61.8 / 65 / 78.6 retracements on the last real swing (ZigZag, ATR-based, confirmed pivots), golden pocket and cross-timeframe clusters across all 14 timeframes.",
    related: ["confluence-zones", "anchored-vwap", "volume-profile", "signals"],
    stats: [["14", "Timeframes"], ["2.5×ATR", "ZigZag swing rule"], ["61.8–65", "Golden pocket"], ["No", "Repainting"]],
    guide: GUIDE("After an impulsive swing, pullbacks often stall at retracement ratios of that swing. The 61.8%–65% band — the golden pocket — is watched most closely because so many participants watch it. Swings here are confirmed ZigZag pivots (2.5× ATR reversal), not range extremes, and broken swings are skipped.",
      ["Fibonacci works best as confluence, never alone: stack it with volume levels and VWAPs.",
       "A shallow 38.2% hold signals a strong trend; deep retracements warn of failure.",
       "If price slices through 78.6% with acceptance, the swing idea is usually wrong — that is the invalidation.",
       "Clusters where several timeframes' pockets overlap are the highest-quality levels on this page."],
      [["How is the swing picked?", "ZigZag pivots confirmed by a 2.5× ATR(14) reversal; the last confirmed leg defines the retracement. The provisional extreme is not used, so levels do not repaint."],
       ...stdFaq("Fibonacci Levels")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", tf: ctx.tf && TFS.includes(ctx.tf) ? ctx.tf : "4h",
        market: ctx.market || "futures", mult: 2.5 };
      const symId = uid("fib-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Chart timeframe")}${selectHtml("fib-tf", TFS, S.tf)}
        ${ctlLabel("Market")}${segHtml("fib-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}
        ${ctlLabel("ZigZag")}${segHtml("fib-mult", [[2, "2×ATR"], [2.5, "2.5×ATR"], [3, "3×ATR"]], S.mult)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      bar.querySelector("#fib-tf").onchange = e => { S.tf = e.target.value; update(); };
      wireSeg(bar, "fib-market", v => { S.market = v; update(); });
      wireSeg(bar, "fib-mult", v => { S.mult = +v; update(); });
      async function update() {
        setLoading(out, `Finding swings on 14 timeframes…`, "fib-prog");
        const tick = await ticker(S.symbol, S.market);
        const perTf = await scan(TFS, async tf => {
          const k = await K(S.symbol, tf, 520, S.market);
          const swing = lastSwing(k, S.mult);
          const levels = fibLevelsL(swing);
          const gp = levels.filter(l => l.ratio === 0.618 || l.ratio === 0.65).map(l => l.price);
          return { tf, k, swing, levels, source: k.source, gpLo: Math.min.apply(null, gp), gpHi: Math.max.apply(null, gp),
            price: k.length ? k[k.length - 1].close : null };
        }, { concurrency: 7, onProgress: (d, t) => setProgress(out, "fib-prog", d, t, "Timeframes") });
        if (!alive()) return;
        const main = perTf.find(r => r.tf === S.tf) || perTf[0];
        const price = pickPrice(tick && tick.lastPrice, main.price);
        /* clusters: golden-pocket / 78.6 levels across TFs within 0.3% */
        const levelPool = [];
        perTf.forEach(r => r.levels.filter(l => [0.5, 0.618, 0.65, 0.786].includes(l.ratio))
          .forEach(l => levelPool.push({ price: l.price, tf: r.tf, ratio: l.ratio })));
        const clusters = [];
        levelPool.sort((a, b) => a.price - b.price).forEach(l => {
          const hit = clusters.find(c => Math.abs(c.center / l.price - 1) < 0.003);
          if (hit) { hit.members.push(l); hit.center = hit.members.reduce((a, m) => a + m.price, 0) / hit.members.length; }
          else clusters.push({ center: l.price, members: [l] });
        });
        const strongClusters = clusters.filter(c => new Set(c.members.map(m => m.tf)).size >= 3)
          .sort((a, b) => Math.abs(a.center / price - 1) - Math.abs(b.center / price - 1)).slice(0, 6);
        const inPocket = r => price >= r.gpLo && price <= r.gpHi;
        out.innerHTML = demoNote(tick, perTf) + `
        <div class="kpis">
          ${kpi("Price", fmt(price))}
          ${kpi("Swing (" + esc(S.tf) + ")", fmt(main.swing.low) + " → " + fmt(main.swing.high), main.swing.direction + " leg")}
          ${kpi("Golden pocket (" + esc(S.tf) + ")", fmt(main.gpLo) + " – " + fmt(main.gpHi),
            inPocket(main) ? "price inside the pocket" : pct((price > main.gpHi ? main.gpHi : main.gpLo) / price * 100 - 100) + " to pocket")}
          ${kpi("TFs in pocket", perTf.filter(inPocket).length + " / 14")}
          ${kpi("Strong clusters", strongClusters.length, "3+ timeframes within 0.3%")}
        </div>
        ${chartWrap("Swing retracement — " + esc(S.tf), "fib-chart", "tall")}
        <div style="height:14px"></div>
        <h3 style="margin-bottom:8px">All 14 timeframes</h3>
        ${table(["Timeframe", "Swing", "Direction", "Golden pocket 61.8–65", "78.6%", "Price vs pocket"],
          perTf.map(r => {
            const l786 = r.levels.find(l => l.ratio === 0.786).price;
            const pos = inPocket(r) ? `<b style="color:${AMBER}">IN POCKET</b>`
              : price > r.gpHi ? pct((r.gpHi / price - 1) * 100) + " below price"
              : pct((r.gpLo / price - 1) * 100) + " above price";
            return `<tr${r.tf === S.tf ? ` style="background:rgba(34,211,238,.07)"` : ""}>
              <td><b>${r.tf}</b></td><td>${fmt(r.swing.low)} → ${fmt(r.swing.high)}</td>
              <td class="${r.swing.direction === "up" ? "pos" : "neg"}">${r.swing.direction}</td>
              <td>${fmt(r.gpLo)} – ${fmt(r.gpHi)}</td><td>${fmt(l786)}</td><td>${pos}</td></tr>`;
          }))}
        ${strongClusters.length ? `<h3 style="margin:16px 0 8px">Cross-timeframe clusters</h3>` +
          table(["Cluster price", "Distance", "Timeframes", "Levels"],
            strongClusters.map(c => `<tr><td><b>${fmt(c.center)}</b></td>
              <td class="${cls((c.center / price - 1) * 100)}">${pct((c.center / price - 1) * 100)}</td>
              <td>${Array.from(new Set(c.members.map(m => m.tf))).join(", ")}</td>
              <td style="text-align:left">${c.members.map(m => m.tf + " " + (m.ratio * 100).toFixed(1) + "%").join(" · ")}</td></tr>`)) : ""}
        ${note("Confirmed ZigZag pivots only (" + S.mult + "×ATR) — levels do not repaint. 78.6% acceptance invalidates the swing idea.")}
        `;
        drawCandles(out.querySelector("#fib-chart"), main.k.slice(-180),
          [{ data: ind.ema(closes(main.k), 50), color: "#64769a", label: "EMA 50" }],
          { height: 440, window: 180,
            zones: [{ from: main.gpLo, to: main.gpHi, color: "rgba(245,181,68,.16)",
              label: "Golden pocket", labelColor: "#f5b544" }],
            hlines: main.levels.filter(l => l.ratio > 0 && l.ratio < 1).map(l => ({
              value: l.price,
              color: (l.ratio === 0.618 || l.ratio === 0.65) ? "#f5b544" : "rgba(125,142,168,.9)",
              label: (l.ratio * 100).toFixed(1) + "% " + CH.fmtPrice(l.price) })) });
      }
      await update();
      every(el, 180000, update);
    }
  };

  /* ================================================================
     12. COIN REPORT
     ================================================================ */
  const coinReportTool = {
    id: "coin-report", name: "Coin Report",
    tags: ["Verdict", "Confluence ladder", "Live"],
    desc: "One coin, every tool: a 12-vote verdict from EMAs, RSI, VWAPs, OBV and taker flow, plus zones, the FFT Signals day idea and futures context — one consistent price everywhere.",
    related: ["confluence-dashboard", "signals", "confluence-zones", "rsi-checker"],
    stats: [["12", "Verdict votes"], ["5", "RSI timeframes"], ["5 min", "Full refresh"], ["1", "Consistent price"]],
    guide: GUIDE("The Coin Report pulls the terminal's core reads together so you can sanity-check an idea in one place instead of opening six tabs. Twelve votes — EMA 50 on 1H/4H/1D, EMA 200 on 1D, RSI on 1H/4H/1D, daily/weekly/monthly VWAP, OBV on 4H and UTC-day taker-buy share — are shown as chips so the verdict is auditable, not magic.",
      ["Start with the verdict, then read why: vote chips, nearest zones, funding.",
       "A bullish verdict into a grade-A resistance zone is a reason to wait, not chase.",
       "Use it as a checklist before entry, not as an entry trigger by itself."],
      [["What feeds the verdict?", "The 12 votes above, all closed-candle reads except the live price and UTC-day taker flow (current UTC-day candle, not rolling 24h)."],
       ["Can I share a report?", "Yes — the copy-link button builds a deep link with the symbol in the URL."],
       ...stdFaq("Coin Report")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", market: ctx.market || "futures" };
      const symId = uid("cr-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Market")}${segHtml("cr-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}
        <button class="btn small ghost" id="cr-copy">Copy deep link</button>
        <span class="small muted" id="cr-copied"></span>`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "cr-market", v => { S.market = v; update(); });
      bar.querySelector("#cr-copy").onclick = async () => {
        const link = location.origin + location.pathname + "#/tool/coin-report?symbol=" + S.symbol;
        try { await navigator.clipboard.writeText(link); } catch (e) {}
        bar.querySelector("#cr-copied").textContent = link;
      };
      async function update() {
        setLoading(out, `Compiling report…`);
        const [z, tick, meta, oiInfo, vwaps, sig] = await Promise.all([
          buildZones(S.symbol, S.market, "4h"), ticker(S.symbol, S.market),
          futuresMeta(), openInterestInfo(S.symbol),
          anchoredVwapSet(S.symbol, S.market, ["D", "W", "M"]),
          buildSignal(S.symbol, S.market, "day")
        ]);
        if (!alive()) return;
        const oi = oiInfo.value;
        const price = z.price;
        const tfData = {};
        await Promise.all(["15m", "1h", "4h", "1d", "1w"].map(async tf => {
          const k = await K(S.symbol, tf, 520, S.market);
          const closed = k.slice(0, -1), c = closes(closed);
          tfData[tf] = { k, rsi: lastVal(ind.rsi(c, 14)),
            e21: lastVal(ind.ema(c, 21)), e50: lastVal(ind.ema(c, 50)),
            e100: lastVal(ind.ema(c, 100)), e200: lastVal(ind.ema(c, 200)),
            obvUp: (() => { const o = ind.obv(closed), e = lastVal(ind.ema(o, 21));
              return fin(o[o.length - 1]) && fin(e) ? o[o.length - 1] > e : null; })() };
        }));
        if (!alive()) return;
        const k1d = await K(S.symbol, "1d", 3, S.market);
        const takerShare = k1d.length && fin(k1d[k1d.length - 1].takerBuy) && k1d[k1d.length - 1].volume
          ? k1d[k1d.length - 1].takerBuy / k1d[k1d.length - 1].volume * 100 : null;
        const above = level => fin(level) && fin(price) ? price > level : null;
        const votes = [
          ["EMA50 1H", above(tfData["1h"].e50)], ["EMA50 4H", above(tfData["4h"].e50)],
          ["EMA50 1D", above(tfData["1d"].e50)], ["EMA200 1D", above(tfData["1d"].e200)],
          ["RSI 1H ≥50", fin(tfData["1h"].rsi) ? tfData["1h"].rsi >= 50 : null],
          ["RSI 4H ≥50", fin(tfData["4h"].rsi) ? tfData["4h"].rsi >= 50 : null],
          ["RSI 1D ≥50", fin(tfData["1d"].rsi) ? tfData["1d"].rsi >= 50 : null],
          ["Daily VWAP", above(vwaps.D && vwaps.D.value)],
          ["Weekly VWAP", above(vwaps.W && vwaps.W.value)],
          ["Monthly VWAP", above(vwaps.M && vwaps.M.value)],
          ["OBV 4H rising", tfData["4h"].obvUp],
          ["UTC-day taker buys >50%", takerShare === null ? null : takerShare > 50]
        ];
        const bulls = votes.filter(v => v[1] === true).length;
        const bears = votes.filter(v => v[1] === false).length;
        const naVotes = votes.length - bulls - bears;
        const bullRatio = bulls + bears ? bulls / (bulls + bears) : null;
        const verdict = bullRatio === null ? "No data"
          : bullRatio >= 0.75 ? "Bullish structure" : bullRatio <= 0.25 ? "Bearish structure"
          : bullRatio >= 7 / 12 ? "Bullish lean" : bullRatio <= 5 / 12 ? "Bearish lean" : "Neutral / mixed";
        const fund = meta.find(m => m.symbol === S.symbol);
        const sup = z.zones.find(x => x.type === "Support");
        const res = z.zones.find(x => x.type === "Resistance");
        const chip = ([label, bull]) => bull === null
          ? `<span class="tag" style="color:var(--faint,#7c8594);border-color:var(--line2,#2a303c)" title="Input unavailable — not counted">— ${esc(label)} n/a</span>`
          : `<span class="tag" style="color:${bull ? GREEN : RED};border-color:${bull ? GREEN : RED}">${bull ? "▲" : "▼"} ${esc(label)}</span>`;
        out.innerHTML = demoNote(z, tick, meta, oiInfo, vwaps, sig) + `
        <div class="kpis">
          ${kpi("Verdict", verdict, bulls + " bulls vs " + bears + " bears" +
            (naVotes ? " · " + naVotes + " unavailable, not counted" : "") + " (12 votes)")}
          ${kpi("Price", fmt(price), pct(tick && tick.priceChangePercent) + " 24H · " + esc(S.market))}
          ${kpi("Nearest support", sup ? fmt(sup.price) : "—", sup ? "Grade " + sup.grade + " · " + pct(sup.dist) : "")}
          ${kpi("Nearest resistance", res ? fmt(res.price) : "—", res ? "Grade " + res.grade + " · " + pct(res.dist) : "")}
          ${kpi("Funding (perp)", fmtFunding(fund), fundingSub(fund))}
          ${kpi("Open interest (perp)", oi === null ? "—" : usd(oi * price),
            oiInfo.demo ? "simulated" : "")}
          ${kpi("24H volume", usd(tick && tick.quoteVolume))}
          ${kpi("Taker buys (UTC day so far)", takerShare === null ? "—" : takerShare.toFixed(1) + "%",
            "current UTC-day candle, not rolling 24h")}
        </div>
        <p style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">${votes.map(chip).join("")}</p>
        <div class="scorebar"><i style="--score:${Math.max(bulls, 1)};width:${bulls + bears ? bulls / (bulls + bears) * 100 : 0}%"></i></div>
        <div style="display:flex;justify-content:space-between" class="small muted"><span>0 bears</span><span>6 mixed</span><span>12 bulls</span></div>
        <div style="height:14px"></div>
        ${chartWrap("Price (4h) with nearest graded zones", "cr-chart", "tall")}
        <div class="cols" style="margin-top:14px">
          <div><h3 style="margin-bottom:8px">RSI by timeframe (closed)</h3>
            ${table(["Timeframe", "RSI 14", "State"], ["15m", "1h", "4h", "1d", "1w"].map(tf =>
              `<tr><td><b>${tf}</b></td><td class="${tfData[tf].rsi >= 70 ? "neg" : tfData[tf].rsi <= 30 ? "pos" : ""}"><b>${tfData[tf].rsi === null ? "—" : tfData[tf].rsi.toFixed(1)}</b></td>
               <td>${tfData[tf].rsi >= 70 ? "Overbought" : tfData[tf].rsi <= 30 ? "Oversold" : tfData[tf].rsi >= 50 ? "Bullish side" : "Bearish side"}</td></tr>`))}
            <h3 style="margin:16px 0 8px">FFT Signals — day idea</h3>
            ${sig.trade ? `<div class="panel" style="padding:16px">
                <p><b style="color:${sig.direction === "Long" ? GREEN : RED}">${sig.direction}</b> ·
                ${esc(sig.entryType)} at <b>${fmt(sig.entry)}</b> · stop ${fmt(sig.stop)} ·
                TP1 ${fmt(sig.targets[0].price)} (${sig.targets[0].r.toFixed(2)}R)</p>
                <p class="small muted" style="margin-top:6px">Confluence ${sig.score}/${sig.available || 20}. Educational analytics, not advice — see FFT Signals for the full plan.</p></div>`
              : `<div class="panel" style="padding:16px"><p><b>No trade</b> — ${esc(sig.noTrade || "")}</p></div>`}
          </div>
          <div><h3 style="margin-bottom:8px">Price vs EMAs</h3>
            ${table(["Timeframe", "EMA 21", "EMA 50", "EMA 100", "EMA 200"],
              ["1h", "4h", "1d"].map(tf => `<tr><td><b>${tf}</b></td>
                ${["e21", "e50", "e100", "e200"].map(key =>
                  `<td class="${cls(price - tfData[tf][key])}">${fmt(tfData[tf][key])}</td>`).join("")}</tr>`))}
            <h3 style="margin:16px 0 8px">Anchored VWAPs</h3>
            ${table(["Anchor", "VWAP", "Distance"],
              [["Daily", vwaps.D], ["Weekly", vwaps.W], ["Monthly", vwaps.M]].map(([name, v]) =>
                `<tr><td><b>${name}</b></td><td>${fmt(v && v.value)}</td>
                 <td class="${cls(v && v.value ? (price / v.value - 1) * 100 : null)}">${v && v.value ? pct((price / v.value - 1) * 100) : "—"}</td></tr>`))}
            <h3 style="margin:16px 0 8px">Confluence ladder (nearest zones)</h3>
            ${table(["Zone", "Grade", "Distance"],
              z.zones.slice(0, 6).map(x => `<tr><td><b>${fmt(x.price)}</b> ${esc(x.type)}</td>
                <td>${x.grade}</td><td class="${cls(x.dist)}">${pct(x.dist)}</td></tr>`))}
          </div>
        </div>
        ${note("Educational summary of public data — not a recommendation to buy or sell. Full refresh every 5 minutes.")}
        `;
        drawCandles(out.querySelector("#cr-chart"), z.klines.slice(-160),
          [{ data: ind.ema(closes(z.klines), 50), color: "#a78bfa", label: "EMA 50" }],
          { height: 420, window: 160,
            zones: z.zones.slice(0, 6).map(x => ({ from: x.from, to: x.to,
              color: x.type === "Support" ? "rgba(22,199,132,.13)" : "rgba(234,57,67,.13)",
              label: x.grade + " " + x.type + " " + CH.fmtPrice(x.price),
              labelColor: x.type === "Support" ? "#16c784" : "#ea3943" })) });
      }
      await update();
      every(el, 300000, update);
    }
  };

  /* ================================================================
     13. CONFLUENCE DASHBOARD (free)
     ================================================================ */
  const confluenceDashboardTool = {
    id: "confluence-dashboard", name: "Confluence Dashboard", free: true,
    tags: ["5 timeframes", "20 signals", "Score"],
    desc: "Trend, OBV, RSI and anchored VWAP across five timeframes — 20 checks (live price vs levels, closed-candle indicators) rolled into one bullish/bearish score out of 20.",
    related: ["coin-report", "sector-screener", "signals", "trend-screener"],
    stats: [["20", "Signals"], ["5", "Timeframes"], ["1", "Score /20"], ["0", "Signup needed"]],
    guide: GUIDE("One indicator agreeing means little. This dashboard runs four independent checks — price vs EMA 200, OBV vs its EMA, RSI 14 versus 50, and price vs the matched anchored VWAP (daily↔15m, weekly↔1H, monthly↔4H, quarterly↔1D, yearly↔1W) — on five timeframes, then counts how many point the same way. Price-versus-EMA/VWAP votes use the live price on screen; EMA, OBV and RSI are closed-candle reads, so indicator values do not repaint intra-candle.",
      ["Near 20/20 or 0/20: almost everything agrees — trend with participation.",
       "Near 10/20: timeframes disagree, often a range — patience usually beats forcing a trade.",
       "Short timeframes turning while long ones hold is often a pullback, not a reversal."],
      [["How is the score counted?", "Each of the 20 checks is bullish, bearish, or unavailable when its inputs are missing; the score is bullish checks out of available checks (usually 20). Unavailable checks are never counted bearish."],
       ...stdFaq("Confluence Dashboard")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", market: ctx.market || "futures" };
      const symId = uid("cd-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Market")}${segHtml("cd-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "cd-market", v => { S.market = v; update(); });
      async function update() {
        setLoading(out, `Scoring ${esc(S.symbol)}…`);
        const [conf, tick] = await Promise.all([
          confluence(S.symbol, S.market), ticker(S.symbol, S.market)]);
        const { rows, score, available, price } = conf;
        if (!alive()) return;
        const chip = (label, ok, value) => ok === null
          ? `<span class="tag" style="color:var(--faint,#7c8594);border-color:var(--line2,#2a303c)" title="Input unavailable — not counted">— ${label} n/a</span>`
          : `<span class="tag" style="color:${ok ? GREEN : RED};border-color:${ok ? GREEN : RED}">${ok ? "▲" : "▼"} ${label}${value ? " " + value : ""}</span>`;
        out.innerHTML = demoNote(conf, tick) + `
        <div class="kpis">
          ${kpi("Confluence score", score + " / " + available, verdictOf(score, available) +
            (available < 20 ? " · " + (20 - available) + " check(s) unavailable, not counted" : ""))}
          ${kpi("Price", fmt(price), esc(S.symbol) + " · " + esc(S.market))}
          ${kpi("24H high / low",
            tick && fin(tick.highPrice) && tick.highPrice
              ? fmt(tick.highPrice) + " / " + fmt(tick.lowPrice) : "—",
            tick && fin(tick.priceChangePercent)
              ? pct(tick.priceChangePercent) + " · 24h change" : "24h range")}
          ${kpi("Signals checked", String(available), "of 20 · 4 checks × 5 timeframes · live price vs levels")}
        </div>
        <div class="scorebar"><i style="--score:${Math.max(score, 1)};width:${available ? score / available * 100 : 0}%"></i></div>
        <div style="display:flex;justify-content:space-between" class="small muted">
          <span>0 strong bearish</span><span>5</span><span>10 mixed</span><span>15</span><span>20 strong bullish</span></div>
        <div style="height:16px"></div>
        ${table(["Timeframe", "Trend EMA200", "OBV trend", "RSI 14", "VWAP", "Sub-score"],
          rows.map(r => `<tr><td><b>${r.tf}</b></td>
            <td>${chip(r.checks[0] === null ? "EMA200" : r.checks[0] ? "Above" : "Below", r.checks[0], fmt(r.ema200))}</td>
            <td>${chip(r.checks[1] === null ? "OBV" : r.checks[1] ? "Rising" : "Falling", r.checks[1])}</td>
            <td>${chip(r.rsi === null ? "—" : r.rsi.toFixed(1), r.checks[2])}</td>
            <td>${chip((r.anchor === "D" ? "Daily" : r.anchor === "W" ? "Weekly" : r.anchor === "M" ? "Monthly" : r.anchor === "Q" ? "Quarterly" : "Yearly") + " " + fmt(r.vwap), r.checks[3])}</td>
            <td><b>${r.sub} / ${r.subAvail}</b> <span class="meter" style="display:inline-block;vertical-align:middle;width:64px;min-width:64px"><i style="width:${r.subAvail ? r.sub / r.subAvail * 100 : 0}%;background:${r.subAvail && r.sub / r.subAvail >= 0.75 ? GREEN : r.subAvail && r.sub / r.subAvail <= 0.25 ? RED : AMBER}"></i></span></td></tr>`))}
        ${note("Price-vs-EMA/VWAP votes use the live price; EMA/OBV/RSI are closed-candle reads (forming candle excluded). EMAs are TradingView-seeded. A check with missing inputs shows n/a and is excluded from the score — never counted bearish.")}
        `;
      }
      await update();
      every(el, 120000, update);
    }
  };

  /* ================================================================
     14. FFT SIGNALS
     ================================================================ */
  const signalsTool = {
    id: "signals", name: "FFT Signals",
    tags: ["Scalp/Day/Swing", "Entry·SL·TP"],
    desc: "Confluence, graded zones and RSI/WaveTrend divergence turned into a structured entry / stop / target idea — or a plain 'no trade' when the room is under 1R.",
    related: ["confluence-zones", "coin-report", "position-size", "order-flow"],
    stats: [["3", "Styles scalp/day/swing"], ["3", "Targets"], ["1R", "Minimum room rule"], ["Plain", "'No trade' when split"]],
    guide: GUIDE("FFT Signals only speaks when structure agrees: a directional confluence score plus a nearby graded zone to lean on, checked against RSI and WaveTrend divergence. Entry is market when price is at the zone, otherwise a limit at the zone; the stop sits beyond the swing that formed the zone; targets are the next opposing zones. If the nearest opposing zone is under 1R away, the honest output is 'no trade'.",
      ["Check the reward-to-risk: TP1 under roughly 1.5R needs a very high win rate to survive.",
       "Size the position with the calculator so one loss stays one planned loss.",
       "A limit idea expires when structure changes — re-check confluence before it fills.",
       "This is structured analytics for education, not a signal service. You make every decision."],
      [["Is this a signal service?", "No. It is a structured summary of public analytics. No performance is promised and past structure does not predict future price."],
       ["Why 'no trade' so often?", "Split votes or an opposing zone closer than 1R both fail the rules. Most of trading is waiting."],
       ...stdFaq("FFT Signals")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", mode: "day", market: ctx.market || "futures" };
      const symId = uid("sig-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Style")}${segHtml("sig-mode", [["scalp", "Scalp"], ["day", "Day"], ["swing", "Swing"]], S.mode)}
        ${ctlLabel("Market")}${segHtml("sig-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "sig-mode", v => { S.mode = v; update(); });
      wireSeg(bar, "sig-market", v => { S.market = v; update(); });
      async function update() {
        setLoading(out, `Evaluating ${esc(S.mode)} setup…`);
        const sig = await buildSignal(S.symbol, S.market, S.mode);
        if (!alive()) return;
        const head = `<div class="kpis">
          ${kpi("Price", fmt(sig.price), esc(S.symbol) + " · " + esc(S.mode) + " (" + sig.tf + " / zones " + sig.zoneTf + ")")}
          ${kpi("Confluence", sig.score + " / " + (sig.available || 20), sig.longVotes + " long votes vs " + sig.shortVotes + " short")}
          ${kpi("ATR", fmt(sig.atr))}
          ${sig.reasons.length ? kpi("Divergence", esc(sig.reasons.join(" · "))) : ""}
        </div>`;
        if (!sig.trade) {
          out.innerHTML = demoNote(sig) + head + `
          <div class="panel" style="text-align:center;padding:38px 22px">
            <h3>No trade right now</h3>
            <p class="muted" style="margin-top:8px">${esc(sig.noTrade)}</p>
            <p class="small muted" style="margin-top:10px">Educational analytics only — not financial advice.</p>
          </div>
          <div style="height:14px"></div>${chartWrap("Price (" + sig.tf + ")", "sig-chart")}`;
          drawCandles(out.querySelector("#sig-chart"), sig.klines.slice(-140),
            [{ data: ind.ema(closes(sig.klines), 50), color: "#a78bfa", label: "EMA 50" }],
            { height: 340, window: 140 });
          return;
        }
        const long = sig.direction === "Long";
        out.innerHTML = demoNote(sig) + head + `
        <div class="kpis">
          ${kpi("Direction", `<span style="color:${long ? GREEN : RED}">${sig.direction}</span>`, esc(sig.entryType))}
          ${kpi("Entry", fmt(sig.entry), "Grade " + sig.entryZone.grade + " zone · " + esc(sig.entryZone.srcs.slice(0, 3).join(", ")))}
          ${kpi("Stop loss", fmt(sig.stop), pct(Math.abs(sig.entry - sig.stop) / sig.entry * 100) + " risk")}
          ${sig.targets.map((t, i) => kpi("Target " + (i + 1), fmt(t.price),
            t.r.toFixed(2) + "R" + (t.projected ? " · projected" : " · grade " + t.grade + " zone"))).join("")}
          ${kpi("Reward : risk (TP1)", sig.rr.toFixed(2) + "R",
            sig.roomR ? "nearest opposing zone " + sig.roomR.toFixed(2) + "R away" : "")}
        </div>
        <p class="muted small">Invalidation: ${esc(sig.invalidation)}. Confirm with order flow at the zone and
          <a href="#/tool/position-size">size the position</a> so one loss stays one planned loss.
          Educational analytics, not financial advice — crypto and leveraged trading carry a high risk of loss.</p>
        <div style="height:14px"></div>${chartWrap("Trade plan levels on price (" + sig.tf + ")", "sig-chart", "tall")}`;
        drawCandles(out.querySelector("#sig-chart"), sig.klines.slice(-140),
          [{ data: ind.ema(closes(sig.klines), 50), color: "#a78bfa", label: "EMA 50" }],
          { height: 420, window: 140,
            zones: [{ from: sig.entryZone.from, to: sig.entryZone.to,
              color: "rgba(34,211,238,.13)", label: "Entry zone " + sig.entryZone.grade, labelColor: "#22d3ee" }],
            hlines: [
              { value: sig.entry, color: "#22d3ee", label: "Entry " + CH.fmtPrice(sig.entry), dash: false },
              { value: sig.stop, color: "#ea3943", label: "Stop " + CH.fmtPrice(sig.stop) },
              ...sig.targets.map((t, i) => ({ value: t.price, color: "#16c784",
                label: "TP" + (i + 1) + " " + CH.fmtPrice(t.price) + " " + t.r.toFixed(1) + "R" }))
            ] });
      }
      await update();
      every(el, 180000, update);
    }
  };

  /* ================================================================
     15. RSI CHECKER
     ================================================================ */
  const rsiCheckerTool = {
    id: "rsi-checker", name: "RSI Checker",
    tags: ["14 timeframes", "EMA table", "Auto-refresh"],
    desc: "RSI 1m to monthly at a glance — live and closed readings plus the EMA 21/50/100/200 table, against one consistent price.",
    related: ["rsi-screener", "cipher-b", "confluence-dashboard", "coin-report"],
    stats: [["14", "Timeframes 1m → 1M"], ["2", "RSI values each (live + C)"], ["15–60s", "Auto-refresh"], ["Wilder", "RSI smoothing"]],
    guide: GUIDE("Momentum reads differently per timeframe. This checker lines up all 14 — 1m to monthly — with live (forming) and closed RSI side by side, plus EMA 21/50/100/200 per timeframe. EMAs within ±0.15% of price are highlighted: that is where a cross is about to matter.",
      ["Weekly RSI above 50 with daily pulling back is a classic trend-continuation picture.",
       "All timeframes above 70 usually means late, not early.",
       "Watch RSI reclaiming or losing 50 — it often marks momentum shifts.",
       "Live RSI extreme but closed not: unconfirmed stretch."],
      [["Live or closed candle?", "Both are shown. Live uses the forming candle; C is the last closed candle and cannot repaint."],
       ["Does it match TradingView?", "RSI 14 uses Wilder smoothing and EMAs use TradingView SMA seeding on 520+ candles."],
       ...stdFaq("RSI Checker")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", market: ctx.market || "futures",
        chartTf: "1h", refreshSec: 30 };
      const symId = uid("rc-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Market")}${segHtml("rc-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}
        ${ctlLabel("Chart TF")}${selectHtml("rc-chart-tf", TFS, S.chartTf)}
        ${ctlLabel("Auto-refresh")}${segHtml("rc-refresh", [[15, "15s"], [30, "30s"], [60, "60s"], [0, "Off"]], S.refreshSec)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "rc-market", v => { S.market = v; update(); });
      bar.querySelector("#rc-chart-tf").onchange = e => { S.chartTf = e.target.value; update(); };
      let timer = null;
      wireSeg(bar, "rc-refresh", v => {
        S.refreshSec = +v;
        if (timer) clearInterval(timer);
        if (S.refreshSec) timer = every(el, S.refreshSec * 1000, update);
      });
      async function update() {
        setLoading(out, `Checking 14 timeframes…`);
        const tick = await ticker(S.symbol, S.market);
        const rows = await scan(TFS, async tf => {
          const k = await K(S.symbol, tf, 520, S.market);
          const c = closes(k);
          const rsiArr = ind.rsi(c, 14);
          return { tf, k, source: k.source, rsiLive: lastVal(rsiArr), rsiClosed: prevVal(rsiArr),
            e21: lastVal(ind.ema(c, 21)), e50: lastVal(ind.ema(c, 50)),
            e100: lastVal(ind.ema(c, 100)), e200: lastVal(ind.ema(c, 200)),
            lastClose: c.length ? c[c.length - 1] : null };
        }, { concurrency: 7 });
        if (!alive()) return;
        const price = pickPrice(tick && tick.lastPrice, rows[5].lastClose);
        const chartRow = rows.find(r => r.tf === S.chartTf) || rows[5];
        const emaCell = v => {
          if (!fin(v)) return "<td>—</td>";
          const near = Math.abs(price / v - 1) <= 0.0015;
          return `<td class="${cls(price - v)}" style="${near ? "background:rgba(245,181,68,.2);font-weight:700" : ""}">${fmt(v)}</td>`;
        };
        const rsiCell = v => v === null ? "<td>—</td>"
          : `<td class="${v >= 70 ? "neg" : v <= 30 ? "pos" : ""}"><b>${v.toFixed(1)}</b></td>`;
        out.innerHTML = demoNote(tick, rows) + `
        <div class="kpis">
          ${kpi("Price", fmt(price), esc(S.symbol) + " · one price for every row")}
          ${kpi("Overbought TFs", rows.filter(r => r.rsiClosed >= 70).length + " / 14", "closed RSI ≥70")}
          ${kpi("Oversold TFs", rows.filter(r => r.rsiClosed <= 30).length + " / 14", "closed RSI ≤30")}
          ${kpi("Bullish-side TFs", rows.filter(r => r.rsiClosed >= 50).length + " / 14", "closed RSI ≥50")}
        </div>
        ${chartWrap("RSI 14 — " + esc(S.chartTf) + ", overbought / oversold bands", "rc-chart", "small")}
        <div style="height:14px"></div>
        ${table(["Timeframe", "RSI live", "RSI closed (C)", "EMA 21", "EMA 50", "EMA 100", "EMA 200"],
          rows.map(r => `<tr${r.tf === S.chartTf ? ` style="background:rgba(34,211,238,.07)"` : ""}>
            <td><b>${r.tf}</b></td>${rsiCell(r.rsiLive)}${rsiCell(r.rsiClosed)}
            ${emaCell(r.e21)}${emaCell(r.e50)}${emaCell(r.e100)}${emaCell(r.e200)}</tr>`))}
        ${note("Amber EMA cells are within ±0.15% of price. Auto-refresh pauses while the tab is hidden.")}
        `;
        const rsiSeries = ind.rsi(closes(chartRow.k), 14);
        drawLines(out.querySelector("#rc-chart"),
          [{ data: rsiSeries.slice(-160), color: "#22d3ee", label: "RSI 14 (" + S.chartTf + ")",
             type: "area", fill: "rgba(34,211,238,.12)" }],
          { height: 210, min: 0, max: 100, times: chartRow.k.slice(-160).map(c => c.time),
            yFmt: v => v.toFixed(0),
            bands: [{ from: 70, to: 100, color: "rgba(234,57,67,.08)" },
                    { from: 0, to: 30, color: "rgba(22,199,132,.08)" }],
            hlines: [{ value: 70, color: "#ea3943", label: "70 overbought" },
                     { value: 50, color: "#64769a", label: "50" },
                     { value: 30, color: "#16c784", label: "30 oversold" }] });
      }
      await update();
      timer = every(el, S.refreshSec * 1000, update);
    }
  };

  /* ================================================================
     16. CIPHER B CHECKER
     ================================================================ */
  const cipherBTool = {
    id: "cipher-b", name: "Cipher B Checker",
    tags: ["WaveTrend", "Money flow", "Buy/sell dots"],
    desc: "VuManChu-style Cipher B WaveTrend and money flow on every timeframe: buy/sell dots only on crosses beyond ±53, with divergence flags.",
    related: ["rsi-checker", "signals", "confluence-dashboard", "order-flow"],
    stats: [["±53", "Dot zones"], ["9/12/3", "WaveTrend settings"], ["14", "Timeframes"], ["Closed", "Dot candles"]],
    guide: GUIDE("Cipher B combines WaveTrend momentum (HLC3, channel 9 / average 12 / signal 3, TradingView-seeded EMAs) with money flow. Dots print only when WaveTrend crosses in oversold (green, below −53) or overbought (red, above +53) territory on a closed candle — mid-range crosses mean much less and are not dotted.",
      ["A green dot below −53 after a flush is the textbook long-side mark; a red dot above +53 the mirror.",
       "Divergence between price and WaveTrend often precedes the dot — flagged per timeframe in the table.",
       "Money flow above zero means candle bodies are closing strong; below zero, weak.",
       "'Forming now' means the live candle is crossing in a dot zone but has not closed — it can still vanish."],
      [["Is this the original indicator?", "It is an independent implementation of the widely published WaveTrend/Cipher B formula, not affiliated with any indicator vendor."],
       ["What is money flow?", "SMA of (close−open)/(high−low)×150 over 60 bars, minus 2.5 — candle-body pressure, smoothed."],
       ...stdFaq("Cipher B Checker")]),
    async render(el, ctx) {
      const S = { symbol: ctx.symbol || "BTCUSDT", market: ctx.market || "futures", chartTf: "1h" };
      const symId = uid("cb-sym");
      const { out, bar, alive } = mount(el, `
        ${symbolPickerHtml(symId, S.symbol)}
        ${ctlLabel("Market")}${segHtml("cb-market", [["futures", "Futures"], ["spot", "Spot"]], S.market)}
        ${ctlLabel("Chart TF")}${selectHtml("cb-chart-tf", TFS, S.chartTf)}`);
      wireSymbolPicker(bar, symId, "futures", v => { S.symbol = v; update(); });
      wireSeg(bar, "cb-market", v => { S.market = v; update(); });
      bar.querySelector("#cb-chart-tf").onchange = e => { S.chartTf = e.target.value; update(); };
      async function update() {
        setLoading(out, `Computing WaveTrend on 14 timeframes…`);
        const tick = await ticker(S.symbol, S.market);
        const rows = await scan(TFS, async tf => {
          const k = await K(S.symbol, tf, 520, S.market);
          const cb = ind.cipherB(k);
          const wt1Live = lastVal(cb.wt1), wt1Closed = prevVal(cb.wt1);
          const wt2Closed = prevVal(cb.wt2);
          const lastDot = cb.dots.length ? cb.dots[cb.dots.length - 1] : null;
          const forming = (() => {
            const n = cb.wt1.length;
            if (n < 2 || !fin(cb.wt1[n - 1]) || !fin(cb.wt2[n - 1])) return null;
            const pd = cb.wt1[n - 2] - cb.wt2[n - 2], dd = cb.wt1[n - 1] - cb.wt2[n - 1];
            if (pd <= 1e-9 && dd > 1e-9 && cb.wt1[n - 1] <= -53) return "buy";
            if (pd >= -1e-9 && dd < -1e-9 && cb.wt1[n - 1] >= 53) return "sell";
            return null;
          })();
          const div = divergence(k, cb.wt1);
          return { tf, k, cb, source: k.source, wt1Live, wt1Closed, wt2Closed,
            moneyFlow: lastVal(cb.moneyFlow), lastDot,
            dotAge: lastDot ? k.length - 1 - lastDot.i : null, forming, div,
            lastClose: k.length ? k[k.length - 1].close : null };
        }, { concurrency: 7 });
        if (!alive()) return;
        const price = pickPrice(tick && tick.lastPrice, rows[5].lastClose);
        const chartRow = rows.find(r => r.tf === S.chartTf) || rows[5];
        const zone = v => v === null ? "—" : v > 53 ? "Overbought" : v < -53 ? "Oversold" : "Neutral";
        out.innerHTML = demoNote(tick, rows) + `
        <div class="kpis">
          ${kpi("Price", fmt(price), esc(S.symbol))}
          ${kpi("WaveTrend (" + esc(S.chartTf) + ")", chartRow.wt1Closed === null ? "—" : chartRow.wt1Closed.toFixed(1),
            zone(chartRow.wt1Closed) + " · closed")}
          ${kpi("Money flow (" + esc(S.chartTf) + ")", chartRow.moneyFlow === null ? "—" : chartRow.moneyFlow.toFixed(1),
            chartRow.moneyFlow > 0 ? "bodies closing strong" : "bodies closing weak")}
          ${kpi("Latest dot (" + esc(S.chartTf) + ")",
            chartRow.lastDot ? (chartRow.lastDot.up ? "🟢 Buy" : "🔴 Sell") : "—",
            chartRow.dotAge !== null ? chartRow.dotAge + " bars ago" : "none in window")}
        </div>
        ${chartWrap("WaveTrend + money flow — " + esc(S.chartTf) + " (dots only beyond ±53, closed candles)", "cb-chart", "tall")}
        <div style="height:14px"></div>
        ${table(["Timeframe", "WT1 live", "WT1 closed (C)", "WT2 (C)", "Money flow", "Zone", "Last dot", "Divergence"],
          rows.map(r => `<tr${r.tf === S.chartTf ? ` style="background:rgba(34,211,238,.07)"` : ""}>
            <td><b>${r.tf}</b></td>
            <td>${r.wt1Live === null ? "—" : r.wt1Live.toFixed(1)}${r.forming ? ` <span class="tag" style="color:${AMBER}">forming ${r.forming}</span>` : ""}</td>
            <td class="${r.wt1Closed > 53 ? "neg" : r.wt1Closed < -53 ? "pos" : ""}"><b>${r.wt1Closed === null ? "—" : r.wt1Closed.toFixed(1)}</b></td>
            <td>${r.wt2Closed === null ? "—" : r.wt2Closed.toFixed(1)}</td>
            <td class="${cls(r.moneyFlow)}">${r.moneyFlow === null ? "—" : r.moneyFlow.toFixed(1)}</td>
            <td>${zone(r.wt1Closed)}</td>
            <td>${r.lastDot ? (r.lastDot.up ? "🟢 buy" : "🔴 sell") + " · " + r.dotAge + " bars" : "—"}</td>
            <td>${r.div.bear ? `<span class="neg">Bearish</span>` : r.div.bull ? `<span class="pos">Bullish</span>` : "—"}</td></tr>`))}
        ${note("Dots require a WaveTrend cross beyond ±53 on a closed candle. 'Forming' crosses can still disappear before the close.")}
        `;
        const cb = chartRow.cb, off = Math.max(0, cb.wt1.length - 160);
        const hist = cb.wt1.map((v, i) => fin(v) && fin(cb.wt2[i]) ? v - cb.wt2[i] : null);
        drawLines(out.querySelector("#cb-chart"), [
          { data: hist.slice(-160), label: "WT histogram", type: "bar",
            color: v => v >= 0 ? "rgba(22,199,132,.5)" : "rgba(234,57,67,.5)" },
          { data: cb.wt1.slice(-160), color: "#22d3ee", label: "WT1",
            dots: cb.dots.filter(d => d.i >= off).map(d => ({ i: d.i - off, up: d.up })) },
          { data: cb.wt2.slice(-160), color: "#f5b544", label: "WT2" },
          { data: cb.moneyFlow.slice(-160), color: "rgba(22,199,132,.8)", label: "Money flow", width: 1.2 }
        ], { height: 420, zero: true, times: chartRow.k.slice(-160).map(c => c.time),
          yFmt: v => v.toFixed(0),
          bands: [{ from: 53, to: 120, color: "rgba(234,57,67,.07)" },
                  { from: -120, to: -53, color: "rgba(22,199,132,.07)" }],
          hlines: [{ value: 53, color: "#ea3943", label: "53 overbought" },
                   { value: -53, color: "#16c784", label: "-53 oversold" }] });
      }
      await update();
      every(el, 120000, update);
    }
  };

  /* ================================================================
     17. POSITION SIZE CALCULATOR (free)
     ================================================================ */
  const positionSizeTool = {
    id: "position-size", name: "Position Size Calculator", free: true, noSymbol: true, noTf: true,
    tags: ["Account size", "Risk %", "Stop-loss %"],
    desc: "USD position value from portfolio size, risk percentage and stop distance — three inputs, instant result, before fees and slippage.",
    related: ["signals", "confluence-dashboard", "sector-screener", "coin-report"],
    stats: [["3", "Inputs"], ["USD", "Position value out"], ["%", "Stop distance"], ["0", "Signup needed"]],
    guide: GUIDE("Position sizing decides how much a wrong idea costs. Enter your portfolio value, the percentage you are willing to lose on this trade, and how far your stop is from entry. The result is total USD exposure; margin and leverage are separate calculations.",
      ["Worked example: $5,000 portfolio, 1% risk, 2% stop → $50 risk budget → $2,500 position.",
       "Fees, funding and slippage are excluded, so real losses can exceed the estimate — a stop can also fill worse than planned in fast markets.",
       "Optional extras below convert the USD value into coin quantity and estimate margin/liquidation at a chosen leverage."],
      [["What is the formula?", "Position value = portfolio × risk % ÷ stop distance %."],
       ["Does it include leverage?", "The core result is exposure, not margin. The optional leverage panel estimates margin and an approximate isolated liquidation distance."],
       ["Does it include fees?", "No. Taker fees, funding and slippage come on top of the risk budget."],
       ...stdFaq("Position Size Calculator")]),
    async render(el) {
      clearTimers(el);
      el.innerHTML = `
      <div class="cols">
        <div class="panel" style="padding:20px">
          <label>Portfolio value (USD)</label>
          <input type="number" id="ps-port" value="5000" min="0" style="width:100%;margin:6px 0 14px">
          <label>Risk per trade (%)</label>
          <input type="number" id="ps-risk" value="1" step="0.1" min="0" style="width:100%;margin:6px 0 14px">
          <label>Stop distance (%)</label>
          <input type="number" id="ps-stop" value="2" step="0.1" min="0" style="width:100%;margin:6px 0 16px">
          <button class="btn" id="ps-go" style="width:100%">Calculate position size</button>
          <p class="small muted" style="margin-top:12px">Position value = portfolio × risk % ÷ stop distance %. Results update as you type.</p>
          <h3 style="margin:18px 0 8px">Optional extras</h3>
          <label class="small">Entry price (for coin quantity)</label>
          <input type="number" id="ps-entry" placeholder="Entry price in USD" style="width:100%;margin:6px 0 12px">
          <label class="small">Leverage × (for margin estimate)</label>
          <input type="number" id="ps-lev" placeholder="e.g. 5" min="1" max="125" style="width:100%;margin:6px 0 4px">
        </div>
        <div>
          <div class="panel" id="ps-out" style="padding:20px"></div>
          <div class="panel" style="padding:20px;margin-top:14px">
            <h3 style="margin-bottom:8px">What this excludes</h3>
            <p class="muted small">Exchange fees (taker fees on entry and exit), funding payments while the position is open,
            and slippage — in fast markets a stop can fill materially worse than its trigger price.
            Keep the risk budget small enough that fees plus a bad fill still leave the loss acceptable.
            This calculator is educational; it is not financial advice.</p>
          </div>
        </div>
      </div>`;
      const calc = () => {
        const port = +el.querySelector("#ps-port").value;
        const risk = +el.querySelector("#ps-risk").value;
        const stop = +el.querySelector("#ps-stop").value;
        const entry = +el.querySelector("#ps-entry").value;
        const levRaw = +el.querySelector("#ps-lev").value;
        const lev = levRaw >= 1 ? Math.min(125, levRaw) : 0;
        const r = ind.positionSize(port, risk, stop);
        const valid = r.positionUsd > 0;
        el.querySelector("#ps-out").innerHTML = valid ? `
          <div class="kpis" style="margin:0">
            ${kpi("Risk budget", "$" + fmt(r.riskUsd, 2), risk + "% of $" + fmt(port, 0))}
            ${kpi("Position value", "$" + fmt(r.positionUsd, 2), "total USD exposure")}
            ${entry > 0 ? kpi("Coin quantity", fmt(r.positionUsd / entry,
              r.positionUsd / entry >= 1000 ? 2 : r.positionUsd / entry >= 1 ? 4 : 8), "at entry " + fmt(entry)) : ""}
            ${lev >= 1 ? kpi("Margin required", "$" + fmt(r.positionUsd / lev, 2), "at " + lev + "× leverage") : ""}
            ${lev >= 1 ? kpi("Approx. liquidation move", "±" + ((100 / lev) * 0.92).toFixed(1) + "%",
              "adverse move, isolated, before maintenance margin" + (levRaw > 125 ? " · leverage capped at 125×" : "")) : ""}
          </div>
          ${risk > 5 ? `<p class="small" style="margin-top:14px;color:var(--amber,#f5b544)"><b>High risk:</b> risking ${risk}% of the portfolio on one trade is far above the 0.5–2% most risk frameworks use.</p>` : ""}
          <p class="muted small" style="margin-top:14px">If price moves the full ${stop}% stop distance against you,
          the estimated loss is the $${fmt(r.riskUsd, 2)} risk budget — before fees, funding and slippage.</p>`
          : `<p class="muted">Enter a portfolio value, risk % and stop distance above zero to calculate.</p>`;
      };
      el.querySelector("#ps-go").onclick = calc;
      ["#ps-port", "#ps-risk", "#ps-stop", "#ps-entry", "#ps-lev"].forEach(id =>
        el.querySelector(id).addEventListener("input", calc));
      calc();
    }
  };

  /* ---------------- registry (reference order) ---------------- */
  const TOOLS = [orderFlowTool, footprintTool, volumeProfileTool, tpoTool,
    sectorScreenerTool, rsiScreenerTool, futuresScreenerTool, trendScreenerTool,
    confluenceZonesTool, anchoredVwapTool, fibonacciTool, coinReportTool,
    confluenceDashboardTool, signalsTool, rsiCheckerTool, cipherBTool, positionSizeTool];
  TOOLS.forEach(t => {
    t.faq = t.guide.faqs;
    t.teaser = t.desc;
    t.badge = t.free ? "Free · no signup" : "Free account";
  });

  /* Gated teaser: marketing copy + stats only — the live tool is NEVER
     rendered behind the lock overlay. Shell calls this when locked. */
  function renderTeaser(tool, el) {
    el.innerHTML = `<div style="text-align:center;padding:26px 18px">
      <span class="pill ${tool.free ? "free" : "gated"}">${esc(tool.badge)}</span>
      <h3 style="margin:14px 0 8px">${esc(tool.name)}</h3>
      <p class="muted" style="max-width:620px;margin:0 auto">${esc(tool.teaser)}</p>
      <div class="stats" style="justify-content:center;margin-top:18px">
        ${(tool.stats || []).map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}
      </div>
      <p class="small muted" style="margin-top:14px">Unlock free with a partner-exchange account + UID — no card, no paid plan.</p>
    </div>`;
  }

  /* Feature-page headlines (shell uses tool.headline for the lead line) */
  const HEADLINES = {
    "order-flow": "See who is pushing price, and where size is waiting.",
    "footprint": "Inside every candle: buying and selling at each price.",
    "volume-profile": "Support and resistance, drawn by traded volume.",
    "tpo": "Time at price: balance, trend and the day type in plain English.",
    "sector-screener": "Which narrative is money rotating into right now?",
    "rsi-screener": "Every perpetual, checked for stretched momentum.",
    "futures-screener": "Funding, open interest and exact rolling change, market-wide.",
    "trend-screener": "Trend and participation, aligned or not, coin by coin.",
    "confluence-zones": "Levels where six independent families agree.",
    "anchored-vwap": "Who is winning the auction — today, this week, this year?",
    "fibonacci": "The golden pocket on the last real swing, every timeframe.",
    "coin-report": "One coin, twelve votes, one auditable verdict.",
    "confluence-dashboard": "Twenty checks, five timeframes, one score.",
    "signals": "A structured idea — or an honest 'no trade'.",
    "rsi-checker": "Momentum on all 14 timeframes, live and closed.",
    "cipher-b": "WaveTrend dots only where they matter: beyond ±53.",
    "position-size": "Decide what a wrong idea costs, before you enter."
  };
  TOOLS.forEach(t => { t.headline = HEADLINES[t.id] || t.desc; });
  /* "What it shows" feature cards (shell renders tool.features) */
  const FEATURES = {
    "order-flow": [["Session volume profiles", "Daily, weekly and monthly profiles with naked POCs."],
      ["Bar Stats", "Volume, delta and % delta per candle, σ-highlighted vs the prior 60 bars."],
      ["CVD & divergence", "Cumulative delta anchored to session, week or 24H, with divergence flags."],
      ["Whales & liquidations", "$20M+ aggregated bubbles, ≥$100k prints, live liq stream + estimated levels."],
      ["7-exchange ladder", "Aggregated depth ±0.25–10% with cumulative size and wall tags."],
      ["Alerts", "Whale, liquidation cascade, wall and divergence alerts in-page and via browser notification."]],
    "footprint": [["Three footprint views", "Delta, bid × ask or volume per price row; green buying, purple selling."],
      ["Stacked imbalances", "Diagonal ≥3× imbalances boxed; stacks labeled SI with a line until retest."],
      ["Liquidity heatmap", "Depth heatmap recorded on this device with a reload-proof archive; gaps shown blank, never interpolated."],
      ["Aggregated CVD", "Spot and futures CVD panes with per-market toggles, plus bar delta."],
      ["Profiles & DOM", "VPSV session or visible-range profile and the aggregated ladder beside the chart."],
      ["36 drawing tools, alerts, layouts", "Lines, channels, shapes, fib/Gann, measure/position, annotations — select, drag, undo/redo, saved per symbol; price alerts; 1/2/4 charts."]],
    "volume-profile": [["POC / VAH / VAL", "Developing and previous period, from 1m–12h source candles."],
      ["HVN / LVN", "High-volume shelves and low-volume fast lanes marked per row."],
      ["Naked POCs", "Prior POCs price has not revisited, drawn until touched."],
      ["Dual POC", "Second high-volume shelf detection for two-sided distributions."],
      ["Buy/sell split", "Taker buy (green) vs taker sell (purple) in every row."],
      ["8 periods, 3 row sizes", "Daily to yearly; Fine, Normal or Coarse rows."]],
    "tpo": [["Letter profile", "One letter per 30 minutes at every price traded — not bars."],
      ["Initial balance", "First-hour range vs the 10-session average, 1.5×/2× extensions."],
      ["Open & day type", "Open-drive / rejection / auction and Dalton day-type classification."],
      ["Poor highs/lows", "Flat unfinished extremes and single-print tails flagged."],
      ["Star S/R zones", "Value edges, POCs, IB extensions and naked POCs, star-rated."],
      ["Plain-English read", "Controller, shape, rotation factor and if/then scenarios."]],
    "sector-screener": [["26 sectors, 1,092 coins", "Full sector map with live-member counts per market."],
      ["Exact rolling change", "1H/4H/24H versus the price precisely that long ago."],
      ["Median ⇄ cap-weighted", "Cap-weighting with a 20% per-coin cap."],
      ["Rotation strips", "Leading today, rotating in and rotating out by rank shift."],
      ["Drill-down", "Click a sector for its member coins with 1H/4H/24H."],
      ["3 markets, 60s refresh", "Binance spot, Binance futures, Bybit perps."]],
    "rsi-screener": [["Whole-market scan", "Every USDT perpetual, batched with progress and caching."],
      ["Live + closed RSI", "Forming-candle and closed-candle readings side by side."],
      ["15m/1H/4H/1D columns", "Closed RSI context for every match."],
      ["OB/OS filters", "Adjustable thresholds, either-extreme view."],
      ["Market-cap filter", "Live caps when available; disabled honestly when not."],
      ["Built timeframes", "10m and 8h clock-built from 5m/4h candles."]],
    "futures-screener": [["All USDT-M perps", "One sortable, searchable table."],
      ["Rolling 1/4/12/24H", "Exact change versus precisely X hours ago."],
      ["Funding", "Rate with /4h and /1h interval tags where they differ."],
      ["Open interest", "OI in USD per perp plus market total."],
      ["Volume & market cap", "24H quote volume and caps with a $50M filter."],
      ["Auto-refresh", "2 or 5 minute refresh, extremes in the header stats."]],
    "trend-screener": [["Price vs EMA", "Closed-candle read on 1,000 TradingView-seeded candles."],
      ["OBV vs its EMA", "Participation confirmation beside price trend."],
      ["Alignment score", "Both up, both down or mixed — with breadth stats."],
      ["Live flip warnings", "→ marks reads the forming candle would flip."],
      ["By sector", "Filter or group all coins by their sector."],
      ["Bars since cross", "How long the current trend read has held."]],
    "confluence-zones": [["Six level families", "VP, VWAP, Fibonacci, EMAs, structure, round numbers."],
      ["A–C grades", "Weighted family agreement, not just source count."],
      ["Zone bands", "Clustered bands with width, not single tick lines."],
      ["Live price ladder", "Resistance above, support below, placed by distance."],
      ["Zone detail", "Sources, 4H touches and resting liquidity per zone."],
      ["Naked POCs included", "Unrevisited session POCs join the stack."]],
    "anchored-vwap": [["6 calendar anchors", "Daily, weekly, monthly, quarterly, 6-month, yearly (UTC)."],
      ["Developing + previous", "Two values per anchor, finished levels included."],
      ["Distance from price", "Percent away and bullish/bearish bias per anchor."],
      ["Exact formula", "Σ typical price × volume ÷ Σ volume from the anchor."],
      ["Chart levels", "All twelve levels on one chart, labels de-collided."],
      ["Live refresh", "Price and distances update every minute."]],
    "fibonacci": [["Real swings", "ZigZag 2.5×ATR confirmed pivots — no range extremes, no repaint."],
      ["Golden pocket", "61.8–65% band shaded on chart and table."],
      ["14 timeframes", "Swing, pocket and 78.6% for 1m through monthly."],
      ["Clusters", "Levels where 3+ timeframes agree within 0.3%."],
      ["Invalidation", "78.6% acceptance kills the swing idea — stated plainly."],
      ["Adjustable ZigZag", "2×, 2.5× or 3× ATR swing sensitivity."]],
    "coin-report": [["12-vote verdict", "EMA, RSI, VWAP, OBV and taker-flow votes as auditable chips."],
      ["One consistent price", "The same price in KPIs, tables and chart."],
      ["Zones ladder", "Nearest graded support/resistance with distances."],
      ["FFT Signals idea", "The day-style plan or plain no-trade, inline."],
      ["Futures context", "Funding, open interest, volume, taker-buy share."],
      ["Deep links", "Copy a shareable ?symbol= report link."]],
    "confluence-dashboard": [["20 signals", "Trend, OBV, RSI and VWAP on five timeframes."],
      ["Score /20 with scale", "Strong bearish to strong bullish, per-TF /4."],
      ["Matched VWAPs", "Daily↔15m through yearly↔1W calendar anchors."],
      ["Closed-candle reads", "The score cannot repaint intra-candle."],
      ["Any symbol", "Search the full USDT universe."],
      ["No signup", "Free tool — open it now."]],
    "signals": [["Scalp / day / swing", "Three styles with matched timeframes and zone horizons."],
      ["Entry, stop, TP1–TP3", "Limit or market entry at a graded zone; targets at opposing zones."],
      ["1R minimum room", "No trade when the nearest opposing zone is under 1R."],
      ["Divergence inputs", "RSI and WaveTrend divergence adjust the vote count."],
      ["Plain no-trade", "Split votes produce 'no trade', with the reason."],
      ["R:R up front", "Reward-to-risk per target before you commit."]],
    "rsi-checker": [["14 timeframes", "1m to monthly in one table."],
      ["Live + closed RSI", "Forming and confirmed readings side by side."],
      ["EMA 21/50/100/200", "Per timeframe, ±0.15% proximity highlighted."],
      ["One price", "A single consistent price for every row."],
      ["RSI chart", "Banded overbought/oversold chart on your timeframe."],
      ["Auto-refresh", "15/30/60s, pauses when the tab is hidden."]],
    "cipher-b": [["WaveTrend 9/12/3", "HLC3 with TradingView-seeded EMAs."],
      ["Dots beyond ±53", "Buy/sell dots only on closed-candle OB/OS crosses."],
      ["Money flow", "Candle-body pressure, SMA 60 − 2.5."],
      ["All-timeframe table", "WT1 live/closed, WT2, zone, last dot, divergence."],
      ["Forming-now flags", "Live crosses in dot zones labeled unconfirmed."],
      ["WT histogram", "WT1−WT2 bars under the WaveTrend lines."]],
    "position-size": [["3 inputs", "Portfolio, risk % and stop distance %."],
      ["USD position value", "Exposure out, with the risk budget beside it."],
      ["Instant result", "Risk budget and USD exposure update as you type."],
      ["Fees/slippage note", "What the estimate excludes, stated plainly."],
      ["Optional extras", "Coin quantity, margin and approximate liquidation move."],
      ["No signup", "Free tool — open it now."]]
  };
  TOOLS.forEach(t => { t.features = FEATURES[t.id] || []; });

  /* Gating enforcement: a locked tool renders the TEASER ONLY — the live
     tool never runs behind the shell's lock overlay. Demo unlock
     (localStorage fft_unlocked without a session) is labeled in-tool. */
  const unlockedState = () => {
    try {
      const session = JSON.parse(localStorage.getItem("fft_session") || "null");
      if (session) return "account";
      if (localStorage.getItem("fft_unlocked") === "1") return "demo";
    } catch (e) {}
    return null;
  };
  TOOLS.forEach(t => {
    if (t.free) return;
    const original = t.render.bind(t);
    t.render = async (el, ctx) => {
      const state = unlockedState();
      if (!state) { clearTimers(el); renderTeaser(t, el); return; }
      if (state === "demo") {
        el.innerHTML = `<div class="banner show" style="margin-bottom:14px"><b>Full access</b> — you are exploring the complete terminal. Create a free account with your partner-exchange UID to keep access on every device.</div><div class="tool-inner"></div>`;
        return original(el.querySelector(".tool-inner"), ctx || {});
      }
      return original(el, ctx || {});
    };
  });

  window.FFT_TOOLS = TOOLS;
  window.FFT_HELP = { fmt, pct, cls, esc, usd, drawLines, drawCandles, kpi, demoNote, table,
    confluence, zones: buildZones, buildZones, buildSignal, renderTeaser,
    TFS, TF_MS, ind, isDemo };
})();
