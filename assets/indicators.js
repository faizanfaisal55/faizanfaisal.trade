/* FFT indicator math — pure functions, testable in Node (UMD). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FFT_IND = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const closes = k => k.map(c => +c.close);
  function ema(values, period) {
    if (!values.length) return [];
    const k = 2 / (period + 1), out = [values[0]];
    for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
    return out;
  }
  function sma(values, period) {
    const out = [];
    for (let i = 0; i < values.length; i++) {
      const s = values.slice(Math.max(0, i - period + 1), i + 1);
      out.push(s.reduce((a, b) => a + b, 0) / s.length);
    }
    return out;
  }
  function rsi(values, period = 14) {
    if (values.length < period + 1) return values.map(() => 50);
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) { const d = values[i] - values[i - 1]; if (d > 0) gain += d; else loss -= d; }
    gain /= period; loss /= period;
    const out = new Array(period).fill(50);
    out.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
    for (let i = period + 1; i < values.length; i++) {
      const d = values[i] - values[i - 1];
      gain = (gain * (period - 1) + Math.max(d, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
      out.push(loss === 0 ? 100 : 100 - 100 / (1 + gain / loss));
    }
    return out;
  }
  function obv(klines) {
    const out = [0];
    for (let i = 1; i < klines.length; i++) {
      const d = Math.sign(+klines[i].close - +klines[i - 1].close);
      out.push(out[i - 1] + d * +klines[i].volume);
    }
    return out;
  }
  function anchoredVwap(klines, fromIndex = 0) {
    let pv = 0, vol = 0; const out = [];
    for (let i = 0; i < klines.length; i++) {
      if (i >= fromIndex) {
        const tp = (+klines[i].high + +klines[i].low + +klines[i].close) / 3;
        pv += tp * +klines[i].volume; vol += +klines[i].volume;
      }
      out.push(vol ? pv / vol : +klines[i].close);
    }
    return out;
  }
  function atr(klines, period = 14) {
    const trs = klines.map((c, i) => i === 0 ? +c.high - +c.low :
      Math.max(+c.high - +c.low, Math.abs(+c.high - +klines[i - 1].close), Math.abs(+c.low - +klines[i - 1].close)));
    return sma(trs, period);
  }
  /* Volume profile: spread each candle's volume evenly across bins it spans. */
  function volumeProfile(klines, bins = 40) {
    if (!klines.length) return { bins: [], poc: 0, vah: 0, val: 0 };
    const lo = Math.min(...klines.map(c => +c.low)), hi = Math.max(...klines.map(c => +c.high));
    const step = (hi - lo) / bins || 1, arr = new Array(bins).fill(0);
    for (const c of klines) {
      const a = Math.max(0, Math.floor((+c.low - lo) / step)), b = Math.min(bins - 1, Math.floor((+c.high - lo) / step));
      const share = +c.volume / (b - a + 1);
      for (let i = a; i <= b; i++) arr[i] += share;
    }
    const total = arr.reduce((x, y) => x + y, 0);
    let pocIdx = arr.indexOf(Math.max(...arr));
    let up = pocIdx, down = pocIdx, acc = arr[pocIdx];
    while (acc < total * 0.7 && (up < bins - 1 || down > 0)) {
      const nextUp = up < bins - 1 ? arr[up + 1] : -1, nextDown = down > 0 ? arr[down - 1] : -1;
      if (nextUp >= nextDown) { up++; acc += arr[up]; } else { down--; acc += arr[down]; }
    }
    return {
      bins: arr.map((v, i) => ({ price: lo + step * (i + 0.5), low: lo + step * i, high: lo + step * (i + 1), volume: v })),
      poc: lo + step * (pocIdx + 0.5), vah: lo + step * (up + 1), val: lo + step * down, total
    };
  }
  function swingLevels(klines, lookback = 120) {
    const s = klines.slice(-lookback);
    const hi = Math.max(...s.map(c => +c.high)), lo = Math.min(...s.map(c => +c.low));
    const hiIdx = s.findIndex(c => +c.high === hi), loIdx = s.findIndex(c => +c.low === lo);
    const up = loIdx < hiIdx, range = hi - lo;
    const ratios = [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.786, 1];
    return { high: hi, low: lo, direction: up ? "up" : "down",
      levels: ratios.map(r => ({ ratio: r, price: up ? hi - range * r : lo + range * r })) };
  }
  /* WaveTrend (Cipher-B style approximation, standard public formula). */
  function waveTrend(klines, n1 = 10, n2 = 21) {
    const ap = klines.map(c => (+c.high + +c.low + +c.close) / 3);
    const esa = ema(ap, n1);
    const d = ema(ap.map((v, i) => Math.abs(v - esa[i])), n1);
    const ci = ap.map((v, i) => d[i] === 0 ? 0 : (v - esa[i]) / (0.015 * d[i]));
    const wt1 = ema(ci, n2), wt2 = sma(wt1, 4);
    const mfi = rsi(closes(klines), 14).map(v => (v - 50) * 2);
    return { wt1, wt2, mfi };
  }
  function positionSize(portfolio, riskPct, stopPct) {
    if (!(portfolio > 0) || !(riskPct > 0) || !(stopPct > 0)) return { riskUsd: 0, positionUsd: 0 };
    const riskUsd = portfolio * riskPct / 100;
    return { riskUsd, positionUsd: riskUsd / (stopPct / 100) };
  }
  function confluenceScore(checks) { return checks.filter(Boolean).length; }
  return { closes, ema, sma, rsi, obv, anchoredVwap, atr, volumeProfile, swingLevels, waveTrend, positionSize, confluenceScore };
});
