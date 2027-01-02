/* Audit Track A: indicator edge cases (degenerate inputs) against
 * assets/indicators.js. Prints JSON observations; no site files touched. */
"use strict";
const path = require("path");
const IND = require(path.join(__dirname, "..", "..", "assets", "indicators.js"));

const out = {};
const K = (i, o, h, l, c, v, tb) =>
  ({ time: i * 3600000, open: o, high: h, low: l, close: c, volume: v, takerBuy: tb });

/* EMA: leading nulls, mid-series null reset, period 1, period > length */
out.ema_leading_nulls = IND.ema([null, null, 1, 2, 3, 4, 5], 3);
out.ema_mid_null = IND.ema([1, 2, 3, 4, null, 10, 11, 12, 13], 3);
out.ema_period1 = IND.ema([5, null, 7], 1);
out.ema_period_gt_len = IND.ema([1, 2], 5);
out.sma_mid_null = IND.sma([1, 2, 3, null, 4, 5, 6], 3);

/* RSI: too short, flat, all-up, all-down (15 closes, period 14) */
out.rsi_too_short = IND.rsi([1, 2, 3], 14);
out.rsi_flat_last = IND.rsi(Array(15).fill(10), 14)[14];
out.rsi_up_last = IND.rsi(Array.from({ length: 15 }, (_, i) => i + 1), 14)[14];
out.rsi_down_last = IND.rsi(Array.from({ length: 15 }, (_, i) => 15 - i), 14)[14];

/* ATR: gap candle (prev close far outside range) */
out.true_ranges_gap = IND.trueRanges([K(0, 10, 11, 9, 10, 1), K(1, 20, 21, 19, 20, 1)]);
out.atr_short = IND.atr([K(0, 10, 11, 9, 10, 1)], 14);

/* VWAP: zero-volume bars, anchor beyond end, negative anchor, all zero vol */
const zv = [K(0, 10, 12, 8, 10, 0), K(1, 10, 12, 8, 10, 0), K(2, 20, 22, 18, 20, 5)];
out.vwap_zero_vol_prefix = IND.anchoredVwap(zv, 0);
out.vwap_anchor_beyond = IND.anchoredVwap(zv, 99);
out.vwap_anchor_negative = IND.anchoredVwap(zv, -5);
out.vwap_all_zero_vol = IND.anchoredVwap(zv.slice(0, 2), 0);

/* CVD klines: null takerBuy in the middle — do later points resume, and
 * does the resumed cumulative silently exclude the unknown bar? */
const cvdK = [K(0, 10, 10, 10, 10, 100, 80), K(1, 10, 10, 10, 10, 100, null),
              K(2, 10, 10, 10, 10, 100, 30)];
out.cvd_klines_null_mid = IND.cvdFromKlines(cvdK);
out.cvd_klines_empty = IND.cvdFromKlines([]);

/* CVD trades: unsorted input, equal timestamps, empty */
out.cvd_trades_unsorted = IND.cvdFromTrades([
  { time: 3000, price: 10, qty: 1, isBuyerMaker: true },
  { time: 1000, price: 10, qty: 2, isBuyerMaker: false },
  { time: 2000, price: 10, qty: 1, isBuyerMaker: false }
]);
out.cvd_trades_empty = IND.cvdFromTrades([]);

/* Cipher B: too short for money flow / wt2; flat series */
const flat = Array.from({ length: 40 }, (_, i) => K(i, 50, 50, 50, 50, 10, 5));
const cbFlat = IND.cipherB(flat);
out.cipher_flat_40 = {
  wt1_first_nonnull: cbFlat.wt1.findIndex(v => v !== null),
  wt2_first_nonnull: cbFlat.wt2.findIndex(v => v !== null),
  money_flow_first_nonnull: cbFlat.moneyFlow.findIndex(v => v !== null),
  dots: cbFlat.dots.filter(Boolean).length
};
const cbShort = IND.cipherB(flat.slice(0, 10));
out.cipher_10_bars = {
  wt1_nonnull: cbShort.wt1.filter(v => v !== null).length,
  wt2_nonnull: cbShort.wt2.filter(v => v !== null).length,
  money_flow_nonnull: cbShort.moneyFlow.filter(v => v !== null).length
};

/* Cipher B degenerate monotonic series: wt1/wt2 converge to exactly
 * +/-66.666...; cross detection has no epsilon deadband, so float noise
 * at equality can manufacture crosses/dots. */
function mono(up) {
  const k = []; let prev = 100;
  for (let i = 0; i < 100; i++) {
    const c = prev + (up ? 1 : -1);
    k.push(K(i, prev, Math.max(prev, c), Math.min(prev, c), c, 100, up ? 80 : 20));
    prev = c;
  }
  return k;
}
for (const up of [true, false]) {
  const cb = IND.cipherB(mono(up));
  out[up ? "cipher_monotonic_up" : "cipher_monotonic_down"] = {
    crosses: cb.crosses,
    dots: cb.dots.map((d, i) => (d ? [i, d] : null)).filter(Boolean),
    wt1_last: cb.wt1[99], wt2_last: cb.wt2[99]
  };
}

console.log(JSON.stringify(out, null, 1));
