/* Faizan Faisal Trades — indicator math (pure functions, UMD: browser + Node).
 *
 * Accuracy conventions (v4):
 *  - EMA is TradingView-seeded: first value = SMA of the first `period`
 *    values, placed at index period-1; earlier bars are null (never a
 *    fabricated seed such as values[0]).
 *  - SMA / RMA (Wilder) likewise return null during warmup.
 *  - RSI is Wilder's: SMA seed of the first `period` gains/losses, then
 *    Wilder recursion; warmup bars are null (no fake 50).
 *  - ATR is Wilder RMA of true range (TradingView ta.atr semantics:
 *    first-bar TR = high-low, seed = SMA of first `period` TRs).
 *  - Anchored VWAP = sum(typical price * volume) / sum(volume),
 *    typical price = (high+low+close)/3.
 *  - Volume profile distributes each candle's volume across price rows
 *    in proportion to the candle's overlap with each row; the 70% value
 *    area expands by the standard Market Profile two-row rule.
 *  - Cipher B: VuManChu WaveTrend (channel 9 / average 12 / signal 3)
 *    on HLC3, dots only on crosses beyond +/-53, money flow
 *    SMA((close-open)/(high-low)*150, 60) - 2.5.
 *  - Unknown taker-buy volume is propagated as null, never estimated
 *    from candle shape.
 * All series outputs are aligned 1:1 with the input; null = not enough
 * history yet (consumers must skip nulls, e.g. closed-candle reads take
 * the last non-null value).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FFT_IND = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const num = v => (v === null || v === undefined || v === "" ? null : +v);
  const closes = k => k.map(c => +c.close);
  const isNum = v => typeof v === "number" && isFinite(v);

  /* ---------- moving averages ---------- */

  /* TradingView EMA: k = 2/(period+1), seeded with SMA of first `period`
     consecutive non-null values. Nulls before the seed (and a null input
     after seeding carries the previous EMA forward only if the gap is a
     leading warmup; mid-series nulls reset the seed requirement). */
  function ema(values, period) {
    const out = new Array(values.length).fill(null);
    if (!values.length || !(period >= 1)) return out;
    if (period === 1) return values.map(v => (isNum(num(v)) ? +v : null));
    const k = 2 / (period + 1);
    let seedSum = 0, seedCount = 0, prev = null;
    for (let i = 0; i < values.length; i++) {
      const v = num(values[i]);
      if (!isNum(v)) { seedSum = 0; seedCount = 0; prev = null; continue; }
      if (prev === null) {
        seedSum += v; seedCount++;
        if (seedCount === period) { prev = seedSum / period; out[i] = prev; }
      } else {
        prev = v * k + prev * (1 - k);
        out[i] = prev;
      }
    }
    return out;
  }

  function sma(values, period) {
    const out = new Array(values.length).fill(null);
    if (!(period >= 1)) return out;
    let sum = 0, count = 0;
    const window = [];
    for (let i = 0; i < values.length; i++) {
      const v = num(values[i]);
      if (!isNum(v)) { window.length = 0; sum = 0; count = 0; continue; }
      window.push(v); sum += v; count++;
      if (window.length > period) sum -= window.shift();
      if (window.length === period) out[i] = sum / period;
    }
    return out;
  }

  /* Wilder RMA: alpha = 1/period, SMA-seeded like TradingView ta.rma. */
  function rma(values, period) {
    const out = new Array(values.length).fill(null);
    if (!(period >= 1)) return out;
    let seedSum = 0, seedCount = 0, prev = null;
    for (let i = 0; i < values.length; i++) {
      const v = num(values[i]);
      if (!isNum(v)) { seedSum = 0; seedCount = 0; prev = null; continue; }
      if (prev === null) {
        seedSum += v; seedCount++;
        if (seedCount === period) { prev = seedSum / period; out[i] = prev; }
      } else {
        prev = (v + prev * (period - 1)) / period;
        out[i] = prev;
      }
    }
    return out;
  }

  /* ---------- RSI / ATR / OBV ---------- */

  /* Wilder RSI. First value at index `period` (needs period+1 closes). */
  function rsi(values, period = 14) {
    const out = new Array(values.length).fill(null);
    if (values.length < period + 1 || !(period >= 1)) return out;
    let gain = 0, loss = 0;
    for (let i = 1; i <= period; i++) {
      const d = +values[i] - +values[i - 1];
      if (d > 0) gain += d; else loss -= d;
    }
    gain /= period; loss /= period;
    const toRsi = (g, l) => (l === 0 ? (g === 0 ? 50 : 100) : g === 0 ? 0 : 100 - 100 / (1 + g / l));
    out[period] = toRsi(gain, loss);
    for (let i = period + 1; i < values.length; i++) {
      const d = +values[i] - +values[i - 1];
      gain = (gain * (period - 1) + Math.max(d, 0)) / period;
      loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
      out[i] = toRsi(gain, loss);
    }
    return out;
  }

  function trueRanges(klines) {
    return klines.map((c, i) => {
      const h = +c.high, l = +c.low;
      if (i === 0) return h - l;
      const pc = +klines[i - 1].close;
      return Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
    });
  }

  /* Wilder ATR (RMA of TR), null warmup of period-1 bars. */
  function atr(klines, period = 14) {
    return rma(trueRanges(klines), period);
  }

  function obv(klines) {
    if (!klines.length) return [];
    const out = [0];
    for (let i = 1; i < klines.length; i++) {
      const d = Math.sign(+klines[i].close - +klines[i - 1].close);
      out.push(out[i - 1] + d * +klines[i].volume);
    }
    return out;
  }

  /* ---------- VWAP ---------- */

  /* Anchored VWAP series from anchorIndex; null before the anchor.
     opts.bands = [1,2] adds volume-weighted stdev bands:
     returns {vwap:[], bands:{1:{upper,lower},...}} when requested,
     otherwise the plain array (back-compatible). */
  function anchoredVwap(klines, anchorIndex = 0, opts) {
    const wantBands = opts && Array.isArray(opts.bands) && opts.bands.length;
    let pv = 0, pv2 = 0, vol = 0;
    const out = new Array(klines.length).fill(null);
    const bandOut = {};
    if (wantBands) for (const m of opts.bands) bandOut[m] = { upper: new Array(klines.length).fill(null), lower: new Array(klines.length).fill(null) };
    for (let i = 0; i < klines.length; i++) {
      if (i < anchorIndex) continue;
      const c = klines[i];
      const tp = (+c.high + +c.low + +c.close) / 3;
      const v = +c.volume || 0;
      pv += tp * v; pv2 += tp * tp * v; vol += v;
      if (vol > 0) {
        const mean = pv / vol;
        out[i] = mean;
        if (wantBands) {
          const variance = Math.max(0, pv2 / vol - mean * mean);
          const sd = Math.sqrt(variance);
          for (const m of opts.bands) {
            bandOut[m].upper[i] = mean + m * sd;
            bandOut[m].lower[i] = mean - m * sd;
          }
        }
      }
    }
    return wantBands ? { vwap: out, bands: bandOut } : out;
  }

  /* ---------- volume profile ---------- */

  /* Two-row value-area expansion (standard Market Profile): starting at
     the POC row, repeatedly compare the sum of the next two rows above
     vs the next two rows below and add the larger side (both rows),
     until >= pct of total is inside. Ties expand upward (documented
     convention). Returns [lowIdx, highIdx]. */
  function valueAreaRange(volumes, pocIdx, pct = 0.7) {
    const total = volumes.reduce((a, b) => a + b, 0);
    let up = pocIdx, down = pocIdx, acc = volumes[pocIdx] || 0;
    const target = total * pct;
    while (acc < target && (up < volumes.length - 1 || down > 0)) {
      const upSum = (up + 1 < volumes.length ? volumes[up + 1] : 0) +
                    (up + 2 < volumes.length ? volumes[up + 2] : 0);
      const downSum = (down - 1 >= 0 ? volumes[down - 1] : 0) +
                      (down - 2 >= 0 ? volumes[down - 2] : 0);
      const canUp = up < volumes.length - 1, canDown = down > 0;
      if (canUp && (!canDown || upSum >= downSum)) {
        const add = Math.min(2, volumes.length - 1 - up);
        for (let j = 1; j <= add; j++) acc += volumes[up + j];
        up += add;
      } else if (canDown) {
        const add = Math.min(2, down);
        for (let j = 1; j <= add; j++) acc += volumes[down - j];
        down -= add;
      } else break;
    }
    return [down, up];
  }

  function pocIndex(volumes, prices) {
    let best = -1, bestVol = -Infinity;
    for (let i = 0; i < volumes.length; i++) {
      if (volumes[i] > bestVol) { bestVol = volumes[i]; best = i; }
    }
    if (best < 0) return 0;
    /* Tie-break: among rows within 1e-12 of max volume, pick the one
       closest to the volume-weighted mean price. */
    let pv = 0, tv = 0;
    for (let i = 0; i < volumes.length; i++) { pv += prices[i] * volumes[i]; tv += volumes[i]; }
    const mean = tv ? pv / tv : prices[best];
    let chosen = best, chosenDist = Math.abs(prices[best] - mean);
    for (let i = 0; i < volumes.length; i++) {
      if (Math.abs(volumes[i] - bestVol) <= 1e-12 * Math.max(1, bestVol)) {
        const d = Math.abs(prices[i] - mean);
        if (d < chosenDist) { chosen = i; chosenDist = d; }
      }
    }
    return chosen;
  }

  /* volumeProfile(klines, rows=40, opts{valueAreaPct=0.7, tickSize})
     Each candle's volume is split across rows in proportion to the
     candle range's overlap with the row (uniform-within-candle is the
     documented approximation; use 1m candles for fidelity).
     Buy/sell split per row only when every candle carries takerBuy;
     otherwise buyVolume/sellVolume/delta are null (never estimated). */
  function volumeProfile(klines, rows = 40, opts = {}) {
    if (rows && typeof rows === "object") { opts = rows; rows = opts.rows || 40; }
    const pct = opts.valueAreaPct || 0.7;
    if (!klines.length) {
      return { bins: [], poc: null, pocLow: null, pocHigh: null, vah: null, val: null,
               hvn: [], lvn: [], dualPoc: null, total: 0, valueAreaPct: pct, buySellKnown: false };
    }
    let lo = Infinity, hi = -Infinity;
    for (const c of klines) { lo = Math.min(lo, +c.low); hi = Math.max(hi, +c.high); }
    if (opts.tickSize > 0) {
      lo = Math.floor(lo / opts.tickSize) * opts.tickSize;
      hi = Math.ceil(hi / opts.tickSize) * opts.tickSize;
      rows = Math.max(1, Math.round((hi - lo) / opts.tickSize));
    }
    if (!(hi > lo)) hi = lo + (Math.abs(lo) * 0.001 || 1);
    rows = Math.max(1, Math.floor(rows));
    const step = (hi - lo) / rows;
    const vol = new Array(rows).fill(0);
    const buy = new Array(rows).fill(0);
    let buySellKnown = true;
    for (const c of klines) {
      const cLo = +c.low, cHi = +c.high, v = +c.volume || 0;
      const tb = num(c.takerBuy);
      if (!isNum(tb)) buySellKnown = false;
      if (!(cHi > cLo)) {
        const i = Math.min(rows - 1, Math.max(0, Math.floor((cLo - lo) / step)));
        vol[i] += v; if (isNum(tb)) buy[i] += tb;
        continue;
      }
      const a = Math.max(0, Math.floor((cLo - lo) / step));
      const b = Math.min(rows - 1, Math.floor((cHi - lo) / step));
      for (let i = a; i <= b; i++) {
        const rowLo = lo + step * i, rowHi = rowLo + step;
        const overlap = Math.min(cHi, rowHi) - Math.max(cLo, rowLo);
        if (overlap <= 0) continue;
        const share = overlap / (cHi - cLo);
        vol[i] += v * share;
        if (isNum(tb)) buy[i] += tb * share;
      }
    }
    const prices = vol.map((_, i) => lo + step * (i + 0.5));
    const total = vol.reduce((a, b) => a + b, 0);
    const pocIdx = pocIndex(vol, prices);
    const [valIdx, vahIdx] = valueAreaRange(vol, pocIdx, pct);
    const mean = total / rows;
    const hvn = [], lvn = [];
    for (let i = 1; i < rows - 1; i++) {
      if (vol[i] >= vol[i - 1] && vol[i] >= vol[i + 1] && vol[i] >= 1.5 * mean && i !== pocIdx)
        hvn.push({ price: prices[i], volume: vol[i], index: i });
      if (vol[i] <= vol[i - 1] && vol[i] <= vol[i + 1] && vol[i] <= 0.5 * mean && vol[i] > 0)
        lvn.push({ price: prices[i], volume: vol[i], index: i });
    }
    /* Dual POC: a second local maximum >=80% of POC volume, at least
       3 rows away, separated by a valley <=60% of the smaller peak. */
    let dualPoc = null;
    for (let i = 0; i < rows; i++) {
      if (Math.abs(i - pocIdx) < 3) continue;
      const isLocalMax = (i === 0 || vol[i] >= vol[i - 1]) && (i === rows - 1 || vol[i] >= vol[i + 1]);
      if (!isLocalMax || vol[i] < 0.8 * vol[pocIdx]) continue;
      const a = Math.min(i, pocIdx), b = Math.max(i, pocIdx);
      let valley = Infinity;
      for (let j = a; j <= b; j++) valley = Math.min(valley, vol[j]);
      if (valley <= 0.6 * Math.min(vol[i], vol[pocIdx]) &&
          (!dualPoc || vol[i] > dualPoc.volume)) {
        dualPoc = { price: prices[i], volume: vol[i], index: i };
      }
    }
    return {
      bins: vol.map((v, i) => ({
        price: prices[i], low: lo + step * i, high: lo + step * (i + 1), volume: v,
        buyVolume: buySellKnown ? buy[i] : null,
        sellVolume: buySellKnown ? v - buy[i] : null,
        delta: buySellKnown ? 2 * buy[i] - v : null,
        inValueArea: i >= valIdx && i <= vahIdx,
        isPoc: i === pocIdx
      })),
      poc: prices[pocIdx], pocLow: lo + step * pocIdx, pocHigh: lo + step * (pocIdx + 1),
      pocIndex: pocIdx, pocVolume: vol[pocIdx],
      vah: lo + step * (vahIdx + 1), val: lo + step * valIdx,
      vahIndex: vahIdx, valIndex: valIdx,
      hvn, lvn, dualPoc, total, rowSize: step, valueAreaPct: pct, buySellKnown
    };
  }

  /* ---------- TPO / Market Profile ---------- */

  const TPO_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

  /* tpoProfile(klines, opts{periodMinutes=30, rows=30, rowSize,
     valueAreaPct=0.7})
     Candles (1m finest, any TF <= period) are grouped into
     periodMinutes buckets aligned to UTC epoch; each period prints its
     letter in every price row its high-low range touches. Session
     selection (which candles) is the caller's job: pass one session.
     Returns rows (ascending price), time POC/VA (two-row rule on TPO
     counts), volume POC/VA, initial balance (first 2 periods),
     poor high/low, single prints, tails, rotation factor, and
     heuristic open/day-type/shape classifications (labeled heuristic:
     Dalton types are interpretive, thresholds documented in
     docs/accuracy-report.md). */
  function tpoProfile(klines, opts = {}) {
    const periodMs = (opts.periodMinutes || 30) * 60000;
    const pct = opts.valueAreaPct || 0.7;
    const empty = { rows: [], periods: [], poc: null, vah: null, val: null,
      volumePoc: null, volumeVah: null, volumeVal: null, ib: null,
      high: null, low: null, poorHigh: false, poorLow: false,
      singlePrints: [], tails: { top: 0, bottom: 0 }, rotationFactor: 0,
      openType: null, dayType: null, shape: null, totalTpo: 0 };
    if (!klines.length) return empty;
    const sorted = klines.slice().sort((a, b) => a.time - b.time);
    const buckets = new Map();
    for (const c of sorted) {
      const key = Math.floor(c.time / periodMs) * periodMs;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(c);
    }
    const periodKeys = Array.from(buckets.keys()).sort((a, b) => a - b);
    const periods = periodKeys.map((key, idx) => {
      const cs = buckets.get(key);
      return {
        index: idx, letter: TPO_LETTERS[idx % TPO_LETTERS.length], time: key,
        open: +cs[0].open, close: +cs[cs.length - 1].close,
        high: Math.max(...cs.map(c => +c.high)),
        low: Math.min(...cs.map(c => +c.low)),
        volume: cs.reduce((a, c) => a + (+c.volume || 0), 0)
      };
    });
    let lo = Infinity, hi = -Infinity;
    for (const p of periods) { lo = Math.min(lo, p.low); hi = Math.max(hi, p.high); }
    if (!(hi > lo)) hi = lo + (Math.abs(lo) * 0.001 || 1);
    let rows = opts.rows || 30, step;
    if (opts.rowSize > 0) {
      step = opts.rowSize;
      lo = Math.floor(lo / step) * step;
      rows = Math.max(1, Math.ceil((hi - lo) / step));
    } else step = (hi - lo) / rows;
    const rowData = Array.from({ length: rows }, (_, i) => ({
      price: lo + step * (i + 0.5), low: lo + step * i, high: lo + step * (i + 1),
      letters: [], tpo: 0, volume: 0
    }));
    for (const p of periods) {
      const a = Math.max(0, Math.floor((p.low - lo) / step));
      const b = Math.min(rows - 1, Math.floor((p.high - lo) / step));
      for (let i = a; i <= b; i++) { rowData[i].letters.push(p.letter); rowData[i].tpo++; }
    }
    /* Volume per row via candle-overlap distribution (as volumeProfile). */
    for (const c of sorted) {
      const cLo = +c.low, cHi = +c.high, v = +c.volume || 0;
      if (!(cHi > cLo)) {
        const i = Math.min(rows - 1, Math.max(0, Math.floor((cLo - lo) / step)));
        rowData[i].volume += v; continue;
      }
      const a = Math.max(0, Math.floor((cLo - lo) / step));
      const b = Math.min(rows - 1, Math.floor((cHi - lo) / step));
      for (let i = a; i <= b; i++) {
        const overlap = Math.min(cHi, rowData[i].high) - Math.max(cLo, rowData[i].low);
        if (overlap > 0) rowData[i].volume += v * overlap / (cHi - cLo);
      }
    }
    const prices = rowData.map(r => r.price);
    const tpos = rowData.map(r => r.tpo);
    const vols = rowData.map(r => r.volume);
    const pocIdx = pocIndex(tpos, prices);
    const [valIdx, vahIdx] = valueAreaRange(tpos, pocIdx, pct);
    const vPocIdx = pocIndex(vols, prices);
    const [vValIdx, vVahIdx] = valueAreaRange(vols, vPocIdx, pct);
    rowData.forEach((r, i) => { r.inValueArea = i >= valIdx && i <= vahIdx; r.isPoc = i === pocIdx; });
    const ibPeriods = periods.slice(0, 2);
    const ib = ibPeriods.length ? {
      high: Math.max(...ibPeriods.map(p => p.high)),
      low: Math.min(...ibPeriods.map(p => p.low)),
      periods: ibPeriods.length
    } : null;
    let rotationFactor = 0;
    for (let i = 1; i < periods.length; i++) {
      rotationFactor += Math.sign(periods[i].high - periods[i - 1].high) +
                        Math.sign(periods[i].low - periods[i - 1].low);
    }
    const topRow = rowData[rows - 1], bottomRow = rowData[0];
    let tailTop = 0, tailBottom = 0;
    for (let i = rows - 1; i >= 0 && rowData[i].tpo === 1; i--) tailTop++;
    for (let i = 0; i < rows && rowData[i].tpo === 1; i++) tailBottom++;
    const range = hi - lo, ibRange = ib ? ib.high - ib.low : range;
    const extUp = ib ? hi - ib.high : 0, extDown = ib ? ib.low - lo : 0;
    const pocPos = range ? (prices[pocIdx] - lo) / range : 0.5;
    let dayType = "normal";
    if (extUp > 0.25 * ibRange && extDown > 0.25 * ibRange) dayType = "neutral";
    else if ((extUp > ibRange || extDown > ibRange) && (pocPos > 0.75 || pocPos < 0.25)) dayType = "trend";
    else if (extUp > 0.5 * ibRange || extDown > 0.5 * ibRange) dayType = "normal-variation";
    else if (range <= ibRange * 1.05 && periods.length >= 6) dayType = "non-trend";
    const shape = pocPos > 0.62 ? "P" : pocPos < 0.38 ? "b" : "D";
    const first = periods[0];
    let openType = "open-auction";
    if (first) {
      const openPos = range ? (first.open - lo) / range : 0.5;
      const firstRange = first.high - first.low;
      if ((openPos <= 0.05 && first.close > first.open) || (openPos >= 0.95 && first.close < first.open))
        openType = firstRange >= 0.5 * ibRange ? "open-drive" : "open-test-drive";
      else if (openPos > 0.05 && openPos < 0.95 && firstRange >= 0.5 * ibRange)
        openType = "open-rejection-reverse";
    }
    return {
      rows: rowData, periods,
      poc: prices[pocIdx], pocIndex: pocIdx,
      vah: lo + step * (vahIdx + 1), val: lo + step * valIdx,
      volumePoc: prices[vPocIdx], volumeVah: lo + step * (vVahIdx + 1), volumeVal: lo + step * vValIdx,
      ib, high: hi, low: lo, rowSize: step,
      poorHigh: topRow.tpo >= 2, poorLow: bottomRow.tpo >= 2,
      singlePrints: rowData.filter((r, i) => r.tpo === 1 && i > 0 && i < rows - 1)
                            .map(r => ({ price: r.price, letter: r.letters[0] })),
      tails: { top: tailTop, bottom: tailBottom },
      rotationFactor, openType, dayType, shape,
      totalTpo: tpos.reduce((a, b) => a + b, 0),
      ibExtension: { up: extUp, down: extDown }
    };
  }

  /* Naked POCs: session POCs (chronological [{poc,high,low,time}])
     that no later session's range has revisited. */
  function nakedPocs(sessions) {
    const out = [];
    for (let i = 0; i < sessions.length; i++) {
      const s = sessions[i];
      if (!isNum(num(s.poc))) continue;
      let revisited = false;
      for (let j = i + 1; j < sessions.length; j++) {
        if (s.poc >= sessions[j].low && s.poc <= sessions[j].high) { revisited = true; break; }
      }
      if (!revisited) out.push({ poc: s.poc, time: s.time != null ? s.time : null, index: i });
    }
    return out;
  }

  /* ---------- swings / Fibonacci ---------- */

  /* Fractal swing pivots: a high pivot needs `left` lower highs before
     and `right` lower highs after (confirmed only after `right` bars,
     so no repainting). opts.mode="zigzag" instead returns alternating
     ATR-filtered pivots (reference Fibonacci method: 2.5x ATR):
     a reversal is confirmed when price retraces >= atrMult*ATR from
     the running extreme; the final running extreme is returned with
     confirmed:false. */
  function swingPivots(klines, opts = {}) {
    if (opts.mode === "zigzag") return zigzagPivots(klines, opts);
    const left = opts.left != null ? opts.left : 2;
    const right = opts.right != null ? opts.right : 2;
    const out = [];
    for (let i = left; i < klines.length - right; i++) {
      const h = +klines[i].high, l = +klines[i].low;
      let isHigh = true, isLow = true;
      for (let j = i - left; j <= i + right; j++) {
        if (j === i) continue;
        if (+klines[j].high >= h) isHigh = false;
        if (+klines[j].low <= l) isLow = false;
      }
      if (isHigh) out.push({ index: i, time: klines[i].time, price: h, type: "high", confirmed: true });
      if (isLow) out.push({ index: i, time: klines[i].time, price: l, type: "low", confirmed: true });
    }
    return out;
  }

  function zigzagPivots(klines, opts = {}) {
    const mult = opts.atrMult || 2.5;
    const atrArr = atr(klines, opts.atrPeriod || 14);
    const out = [];
    if (!klines.length) return out;
    let trend = 0; /* 1 = tracking a high, -1 = tracking a low */
    let extIdx = 0, extPrice = +klines[0].close;
    for (let i = 1; i < klines.length; i++) {
      const h = +klines[i].high, l = +klines[i].low;
      const a = atrArr[i] != null ? atrArr[i] : (atrArr.find(v => v != null) || 0);
      const threshold = mult * a;
      if (trend >= 0 && h > extPrice) { extPrice = h; extIdx = i; }
      if (trend <= 0 && l < extPrice) { extPrice = l; extIdx = i; }
      if (trend >= 0 && threshold > 0 && extPrice - l >= threshold && extIdx < i) {
        out.push({ index: extIdx, time: klines[extIdx].time, price: extPrice, type: "high", confirmed: true });
        trend = -1; extPrice = l; extIdx = i;
      } else if (trend <= 0 && threshold > 0 && h - extPrice >= threshold && extIdx < i) {
        out.push({ index: extIdx, time: klines[extIdx].time, price: extPrice, type: "low", confirmed: true });
        trend = 1; extPrice = h; extIdx = i;
      }
      if (trend === 0) {
        if (h - extPrice > extPrice - l) { trend = 1; extPrice = h; extIdx = i; }
        else { trend = -1; extPrice = l; extIdx = i; }
      }
    }
    out.push({ index: extIdx, time: klines[extIdx].time, price: extPrice,
               type: trend >= 0 ? "high" : "low", confirmed: false });
    /* Drop a leading duplicate-type pivot so the series alternates. */
    const clean = [];
    for (const p of out) {
      const last = clean[clean.length - 1];
      if (last && last.type === p.type) {
        if ((p.type === "high" && p.price > last.price) || (p.type === "low" && p.price < last.price))
          clean[clean.length - 1] = p;
      } else clean.push(p);
    }
    return clean;
  }

  const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.786, 1];
  const FIB_EXTENSIONS = [1.272, 1.414, 1.618];

  /* fibonacciLevels(swing) where swing = {high, low, direction} or
     {from:{price}, to:{price}} or two pivots [p1, p2]. Retracement
     levels measure back from the swing end; golden pocket = 0.618-0.65
     band. Extensions project beyond the swing end. */
  function fibonacciLevels(swing, ratios = FIB_RATIOS) {
    let high, low, direction;
    if (Array.isArray(swing) && swing.length >= 2) {
      const a = swing[swing.length - 2], b = swing[swing.length - 1];
      high = Math.max(a.price, b.price); low = Math.min(a.price, b.price);
      direction = b.price >= a.price ? "up" : "down";
    } else if (swing && swing.from && swing.to) {
      high = Math.max(swing.from.price, swing.to.price);
      low = Math.min(swing.from.price, swing.to.price);
      direction = swing.to.price >= swing.from.price ? "up" : "down";
    } else {
      high = +swing.high; low = +swing.low; direction = swing.direction || "up";
    }
    const range = high - low;
    const at = r => (direction === "up" ? high - range * r : low + range * r);
    const gpA = at(0.618), gpB = at(0.65);
    return {
      high, low, direction, range,
      levels: ratios.map(r => ({ ratio: r, price: at(r) })),
      extensions: FIB_EXTENSIONS.map(r => ({
        ratio: r, price: direction === "up" ? low + range * r : high - range * r
      })),
      goldenPocket: { low: Math.min(gpA, gpB), high: Math.max(gpA, gpB) }
    };
  }

  /* Back-compatible swingLevels: last confirmed ZigZag (2.5x ATR) swing
     when available, else range extremes over the lookback. Same return
     shape as v3 plus goldenPocket/extensions/source. */
  function swingLevels(klines, lookback = 120) {
    const s = klines.slice(-lookback);
    if (!s.length) return { high: null, low: null, direction: "up", levels: [], source: "empty" };
    const pivots = zigzagPivots(s, { atrMult: 2.5 }).filter(p => p.confirmed);
    if (pivots.length >= 2) {
      const fib = fibonacciLevels(pivots.slice(-2));
      return { ...fib, source: "zigzag-2.5atr", pivots: pivots.slice(-2) };
    }
    const hi = Math.max(...s.map(c => +c.high)), lo = Math.min(...s.map(c => +c.low));
    const hiIdx = s.findIndex(c => +c.high === hi), loIdx = s.findIndex(c => +c.low === lo);
    const fib = fibonacciLevels({ high: hi, low: lo, direction: loIdx < hiIdx ? "up" : "down" });
    return { ...fib, source: "range-extremes" };
  }

  /* ---------- Cipher B (VuManChu WaveTrend) ---------- */

  /* cipherB(klines, opts{n1=9, n2=12, signal=3, overbought=53,
     oversold=-53})
     ap = HLC3; esa = EMA(ap, n1); d = EMA(|ap-esa|, n1);
     ci = (ap-esa)/(0.015*d); wt1 = EMA(ci, n2); wt2 = SMA(wt1, signal).
     Money flow = SMA((close-open)/(high-low)*150, 60) - 2.5
     (flat candle high==low contributes 0).
     Dots: buy dot on wt1 crossing above wt2 while wt2 <= oversold;
     sell dot on wt1 crossing below wt2 while wt2 >= overbought.
     `dots` is aligned with input: "buy" | "sell" | null. `crosses`
     lists every cross with its zone for divergence/table use. */
  function cipherB(klines, opts = {}) {
    const n1 = opts.n1 || 9, n2 = opts.n2 || 12, signal = opts.signal || 3;
    const ob = opts.overbought != null ? opts.overbought : 53;
    const os = opts.oversold != null ? opts.oversold : -53;
    const ap = klines.map(c => (+c.high + +c.low + +c.close) / 3);
    const esa = ema(ap, n1);
    const d = ema(ap.map((v, i) => (esa[i] === null ? null : Math.abs(v - esa[i]))), n1);
    const ci = ap.map((v, i) => {
      if (esa[i] === null || d[i] === null) return null;
      return d[i] === 0 ? 0 : (v - esa[i]) / (0.015 * d[i]);
    });
    const wt1 = ema(ci, n2);
    const wt2 = sma(wt1, signal);
    const mfRaw = klines.map(c => {
      const range = +c.high - +c.low;
      const open = isNum(num(c.open)) ? +c.open : +c.close;
      return range > 0 ? ((+c.close - open) / range) * 150 : 0;
    });
    const moneyFlow = sma(mfRaw, 60).map(v => (v === null ? null : v - 2.5));
    const dots = new Array(klines.length).fill(null);
    const crosses = [];
    /* 1e-9 deadband (v4.5.1, audit A9): on a monotonic series wt1/wt2
       converge to equality and float noise (~1e-14) manufactured
       crosses/dots. A cross must clear the deadband on the new side. */
    const EPS = 1e-9;
    for (let i = 1; i < klines.length; i++) {
      if (wt1[i] === null || wt2[i] === null || wt1[i - 1] === null || wt2[i - 1] === null) continue;
      const prevDiff = wt1[i - 1] - wt2[i - 1], diff = wt1[i] - wt2[i];
      const crossUp = prevDiff <= EPS && diff > EPS;
      const crossDown = prevDiff >= -EPS && diff < -EPS;
      if (crossUp) {
        crosses.push({ index: i, type: "buy", wt1: wt1[i], wt2: wt2[i], zone: wt2[i] <= os ? "oversold" : wt2[i] >= ob ? "overbought" : "neutral" });
        if (wt2[i] <= os) dots[i] = "buy";
      } else if (crossDown) {
        crosses.push({ index: i, type: "sell", wt1: wt1[i], wt2: wt2[i], zone: wt2[i] >= ob ? "overbought" : wt2[i] <= os ? "oversold" : "neutral" });
        if (wt2[i] >= ob) dots[i] = "sell";
      }
    }
    const histogram = wt1.map((v, i) => (v === null || wt2[i] === null ? null : v - wt2[i]));
    return { wt1, wt2, moneyFlow, dots, crosses, histogram, overbought: ob, oversold: os };
  }

  /* Back-compatible waveTrend: now the real Cipher B parameters by
     default (9/12/3); mfi is the real money-flow line, not rescaled RSI. */
  function waveTrend(klines, n1 = 9, n2 = 12) {
    const cb = cipherB(klines, { n1, n2 });
    return { wt1: cb.wt1, wt2: cb.wt2, mfi: cb.moneyFlow, moneyFlow: cb.moneyFlow, dots: cb.dots, crosses: cb.crosses };
  }

  /* ---------- order-flow aggregates ---------- */

  /* CVD from trades: aggressive buy = buyer is taker (isBuyerMaker
     false). opts.usd (default true) weights by price*qty, else qty. */
  function cvdFromTrades(trades, opts = {}) {
    const usd = opts.usd !== false;
    const sorted = trades.slice().sort((a, b) => a.time - b.time);
    let cvd = 0, buy = 0, sell = 0;
    const points = sorted.map(t => {
      const v = usd ? +t.price * +t.qty : +t.qty;
      const delta = t.isBuyerMaker ? -v : v;
      if (t.isBuyerMaker) sell += v; else buy += v;
      cvd += delta;
      return { time: t.time, price: +t.price, delta, cvd };
    });
    return { points, cvd, buyVolume: buy, sellVolume: sell, delta: buy - sell, usd };
  }

  /* CVD from candles via taker-buy volume. Candles without takerBuy
     (null) produce null points and complete=false — the delta is
     unknown there, never estimated from candle shape. Points AFTER
     an unknown bar also stay cvd:null (v4.5.1, audit A10): resuming
     accumulation would silently exclude the unknown bar and show a
     wrong cumulative level to anyone plotting points directly.
     Per-bar delta is still reported where it is known. */
  function cvdFromKlines(klines, opts = {}) {
    const usd = !!opts.usd;
    let cvd = 0, complete = true;
    const points = klines.map(c => {
      const tb = num(c.takerBuy);
      if (!isNum(tb)) { complete = false; return { time: c.time, delta: null, cvd: null }; }
      let delta = 2 * tb - +c.volume;
      if (usd) delta *= +c.close;
      if (!complete) return { time: c.time, delta, cvd: null };
      cvd += delta;
      return { time: c.time, delta, cvd };
    });
    return { points, cvd: complete ? cvd : null, complete, usd };
  }

  /* Per-bar stats: volume, delta, delta %, buy/sell split, and z-scores
     vs the prior `lookback` bars (standout = |z| >= 2.5, the reference
     Bar Stats highlight band starts at 2.5 sigma). Delta fields are
     null when takerBuy is unknown. */
  function barStats(klines, opts = {}) {
    const lookback = opts.lookback || 60;
    const vols = klines.map(c => +c.volume || 0);
    const deltas = klines.map(c => {
      const tb = num(c.takerBuy);
      return isNum(tb) ? 2 * tb - (+c.volume || 0) : null;
    });
    const zOf = (arr, i) => {
      const start = Math.max(0, i - lookback);
      const prior = arr.slice(start, i).filter(isNum);
      if (prior.length < 10 || !isNum(arr[i])) return null;
      const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
      const sd = Math.sqrt(prior.reduce((a, b) => a + (b - mean) * (b - mean), 0) / prior.length);
      return sd > 0 ? (arr[i] - mean) / sd : null;
    };
    return klines.map((c, i) => {
      const tb = num(c.takerBuy);
      const volumeZ = zOf(vols, i), deltaZ = zOf(deltas, i);
      return {
        index: i, time: c.time, open: +c.open, high: +c.high, low: +c.low, close: +c.close,
        volume: vols[i],
        buyVolume: isNum(tb) ? tb : null,
        sellVolume: isNum(tb) ? vols[i] - tb : null,
        delta: deltas[i],
        deltaPct: deltas[i] !== null && vols[i] > 0 ? deltas[i] / vols[i] * 100 : null,
        volumeZ, deltaZ,
        standout: (volumeZ !== null && Math.abs(volumeZ) >= 2.5) ||
                  (deltaZ !== null && Math.abs(deltaZ) >= 2.5)
      };
    });
  }

  /* ---------- statistics helpers ---------- */

  /* True median (mean of the two middle values for even counts).
     Ignores null/NaN; empty input -> null. */
  function median(values) {
    const v = values.map(num).filter(isNum).sort((a, b) => a - b);
    if (!v.length) return null;
    const mid = Math.floor(v.length / 2);
    return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  }

  function mean(values) {
    const v = values.map(num).filter(isNum);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }

  /* Cap-weighted mean: weights normalized, any coin above `cap`
     (default 20%) is clipped and the excess redistributed pro-rata,
     iterated to convergence. items: [{w, [key]: value}]. */
  function capWeightedMean(items, key, cap = 0.2) {
    const usable = items.filter(x => isNum(num(x[key])) && +x.w > 0);
    if (!usable.length) return null;
    let ws = usable.map(x => +x.w);
    for (let iter = 0; iter < 50; iter++) {
      const tot = ws.reduce((a, w) => a + w, 0) || 1;
      ws = ws.map(w => w / tot);
      const over = ws.map((w, i) => (w > cap ? i : -1)).filter(i => i >= 0);
      if (!over.length) break;
      let excess = 0;
      for (const i of over) { excess += ws[i] - cap; ws[i] = cap; }
      const under = ws.map((w, i) => (w < cap ? i : -1)).filter(i => i >= 0);
      if (!under.length) break;
      const underTot = under.reduce((a, i) => a + ws[i], 0) || 1;
      for (const i of under) ws[i] += excess * (ws[i] / underTot);
    }
    const tot = ws.reduce((a, w) => a + w, 0) || 1;
    return usable.reduce((a, x, i) => a + (ws[i] / tot) * +x[key], 0);
  }

  function pctChange(from, to) {
    return from > 0 && isNum(num(to)) ? (to / from - 1) * 100 : null;
  }

  /* Exact rolling change from 1m candles: priceThen = open of the 1m
     candle containing (nowMs - hours), priceNow = last close. This is
     the reference definition ("price exactly 60 minutes ago from the
     1m candle"), NOT change since the top of the clock hour. */
  function rollingChangeFromKlines(klines1m, hours, nowMs) {
    if (!klines1m.length) return null;
    const now = nowMs || klines1m[klines1m.length - 1].time + 60000;
    const target = now - hours * 3600000;
    const targetCandleTime = Math.floor(target / 60000) * 60000;
    let then = null;
    for (const c of klines1m) {
      if (c.time === targetCandleTime) { then = c; break; }
      if (c.time < targetCandleTime) then = c;
      else break;
    }
    if (!then || then.time > targetCandleTime) return null;
    const priceNow = +klines1m[klines1m.length - 1].close;
    const priceThen = +then.open;
    return {
      hours, changePct: pctChange(priceThen, priceNow),
      priceNow, priceThen, atTime: then.time, exact: then.time === targetCandleTime
    };
  }

  /* ---------- scoring / sizing ---------- */

  function confluenceScore(checks) { return checks.filter(Boolean).length; }
  /* One row of the 20-vote confluence dashboard. Direction contract:
     price ABOVE EMA200/VWAP is bullish, price BELOW is bearish;
     OBV above its EMA bullish; RSI >= 50 bullish. Null/non-finite
     inputs never vote bullish. Price is the LIVE price (the level
     comparison must match the price on screen); EMA/OBV/RSI are
     closed-candle reads supplied by the caller. */
  function confluenceChecks(x) {
    const fin = v => v !== null && v !== undefined && isFinite(v);
    return [
      fin(x.price) && fin(x.ema200) && x.price > x.ema200,
      fin(x.obv) && fin(x.obvEma) && x.obv > x.obvEma,
      fin(x.rsi) && x.rsi >= 50,
      fin(x.price) && fin(x.vwap) && x.price > x.vwap
    ];
  }

  function positionSize(portfolio, riskPct, stopPct) {
    if (!(portfolio > 0) || !(riskPct > 0) || !(stopPct > 0)) return { riskUsd: 0, positionUsd: 0 };
    const riskUsd = portfolio * riskPct / 100;
    return { riskUsd, positionUsd: riskUsd / (stopPct / 100) };
  }

  /* Entry/stop-price variant: quantity, margin at leverage, fee drag.
     Fees are charged on entry+exit notional at feePct each way. */
  function positionSizeFromPrices(opts = {}) {
    const { portfolio, riskPct, entry, stop, leverage = 1, feePct = 0 } = opts;
    if (!(portfolio > 0) || !(riskPct > 0) || !(entry > 0) || !(stop > 0) || entry === stop)
      return { riskUsd: 0, positionUsd: 0, qty: 0, marginUsd: 0, stopPct: 0, feesUsd: 0 };
    const stopPct = Math.abs(entry - stop) / entry * 100;
    const riskUsd = portfolio * riskPct / 100;
    const positionUsd = riskUsd / (stopPct / 100);
    const qty = positionUsd / entry;
    return {
      riskUsd, positionUsd, qty, stopPct,
      marginUsd: positionUsd / (leverage > 0 ? leverage : 1),
      feesUsd: positionUsd * (feePct / 100) * 2,
      direction: stop < entry ? "long" : "short"
    };
  }

  /* Last non-null value of a series (closed-candle read helper). */
  function lastValue(series) {
    for (let i = series.length - 1; i >= 0; i--) if (series[i] !== null && series[i] !== undefined) return series[i];
    return null;
  }

  return {
    closes, ema, sma, rma, rsi, atr, trueRanges, obv,
    anchoredVwap, volumeProfile, valueAreaRange, tpoProfile, nakedPocs,
    swingPivots, fibonacciLevels, swingLevels,
    cipherB, waveTrend,
    cvdFromTrades, cvdFromKlines, barStats,
    median, mean, capWeightedMean, pctChange, rollingChangeFromKlines,
    confluenceScore, confluenceChecks, positionSize, positionSizeFromPrices, lastValue,
    FIB_RATIOS
  };
});
