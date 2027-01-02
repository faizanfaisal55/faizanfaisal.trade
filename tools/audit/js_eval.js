/* Audit helper: read {klines, trades, anchor} JSON on stdin, run the site's
 * assets/indicators.js on exactly those inputs, print results as JSON.
 * Used by audit_indicators.py for JS-vs-Python-reference comparison. */
"use strict";
const path = require("path");
const IND = require(path.join(__dirname, "..", "..", "assets", "indicators.js"));

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", d => { buf += d; });
process.stdin.on("end", () => {
  const input = JSON.parse(buf);
  const k = input.klines || [];
  const closes = k.map(c => c.close);
  const anchor = input.anchor || 0;
  const cb = IND.cipherB(k);
  const out = {
    ema9: IND.ema(closes, 9),
    ema20: IND.ema(closes, 20),
    ema200: IND.ema(closes, 200),
    rsi14: IND.rsi(closes, 14),
    atr14: IND.atr(k, 14),
    vwap: IND.anchoredVwap(k, anchor),
    vwapBands: IND.anchoredVwap(k, anchor, { bands: [1, 2] }),
    cvdKlinesQty: IND.cvdFromKlines(k),
    cvdKlinesUsd: IND.cvdFromKlines(k, { usd: true }),
    cvdTradesUsd: IND.cvdFromTrades(input.trades || []),
    cvdTradesQty: IND.cvdFromTrades(input.trades || [], { usd: false }),
    cipher: {
      wt1: cb.wt1, wt2: cb.wt2, moneyFlow: cb.moneyFlow,
      dots: cb.dots, crosses: cb.crosses, histogram: cb.histogram
    }
  };
  process.stdout.write(JSON.stringify(out));
});
