/* Accuracy tests: known-answer fixtures (hand/Python-computed,
   independent of the JS under test) + independent recomputation paths
   + data-layer honesty contracts. See docs/accuracy-report.md. */
const I = require("../assets/indicators.js");
const A = require("../assets/api.js");
const X = require("../assets/exchanges.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-9) => a !== null && a !== undefined && Math.abs(a - b) <= eps;

/* ---------- EMA: hand-computed TradingView-seeded fixture ---------- */
// values [10,11,12,11,13,14,13,15,16,15,17], period 5, k=1/3
// seed = SMA(10,11,12,11,13)=11.4 at idx4; then recursion (Python-verified)
const emaFix = I.ema([10, 11, 12, 11, 13, 14, 13, 15, 16, 15, 17], 5);
ok("EMA fixture warmup null", emaFix.slice(0, 4).every(v => v === null));
ok("EMA fixture seed", near(emaFix[4], 11.4, 1e-12));
ok("EMA fixture idx5", near(emaFix[5], 12.266666666666667, 1e-12));
ok("EMA fixture last", near(emaFix[10], 15.323182441700963, 1e-12));
// Independent path: direct weighted-sum expansion of the recursion
{
  const v = [10, 11, 12, 11, 13, 14, 13, 15, 16, 15, 17], k = 1 / 3;
  let expect = (1 - k) ** 6 * 11.4;
  for (let i = 5; i <= 10; i++) expect += k * (1 - k) ** (10 - i) * v[i];
  ok("EMA independent weighted-sum", near(emaFix[10], expect, 1e-12));
}
// Seeding matters: old values[0]-seeded EMA200 on 320 bars differed;
// TV seed must equal SMA of first 200 exactly at idx199.
{
  const v = Array.from({ length: 320 }, (_, i) => 100 + Math.sin(i / 7) * 5 + i * 0.01);
  const e = I.ema(v, 200);
  const sma200 = v.slice(0, 200).reduce((a, b) => a + b, 0) / 200;
  ok("EMA200 seed = SMA200 at idx199", near(e[199], sma200, 1e-9) && e[198] === null);
}

/* ---------- RSI: Wilder's published example series ---------- */
// First RSI(14) for this series is 70.46 in Wilder/TV references.
const rsiSeries = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08,
  45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03, 46.41, 46.22, 45.64,
  46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03, 44.18, 44.22, 44.57];
const rsiFix = I.rsi(rsiSeries, 14);
ok("RSI fixture warmup null (no fake 50)", rsiFix.slice(0, 14).every(v => v === null));
ok("RSI fixture idx14 = 70.4641...", near(rsiFix[14], 70.46413502109705, 1e-9));
ok("RSI fixture idx20", near(rsiFix[20], 62.880718309962404, 1e-9));
ok("RSI fixture last", near(rsiFix[29], 45.499497238680405, 1e-9));

/* ---------- ATR: Wilder RMA fixture (Python-verified) ---------- */
const atrKl = [[10, 9, 9.5], [11, 9.5, 10.5], [12, 10, 11], [11.5, 10.5, 11], [13, 11, 12.5],
  [12.5, 11.5, 12], [14, 12, 13.5], [13.5, 12.5, 13], [15, 13, 14.5], [14.5, 13.5, 14],
  [16, 14, 15.5], [15.5, 14.5, 15], [17, 15, 16.5], [16.5, 15.5, 16], [18, 16, 17.5],
  [17.5, 16.5, 17], [19, 17, 18.5]].map(([h, l, c]) => ({ high: h, low: l, close: c, volume: 1 }));
const atrFix = I.atr(atrKl, 14);
ok("ATR fixture warmup", atrFix[12] === null);
ok("ATR fixture seed idx13", near(atrFix[13], 1.4642857142857142, 1e-12));
ok("ATR fixture last (Wilder, not SMA)", near(atrFix[16], 1.5047506247396918, 1e-12));

/* ---------- VWAP: hand-computed typical-price fixture ---------- */
// TPs 10, 12, 10 with vols 100/200/50 -> (1000+2400+500)/350 = 11.142857...
const vwapKl = [{ high: 12, low: 8, close: 10, volume: 100 },
                { high: 14, low: 10, close: 12, volume: 200 },
                { high: 11, low: 9, close: 10, volume: 50 }];
ok("VWAP fixture", near(I.anchoredVwap(vwapKl, 0)[2], 11.142857142857142, 1e-12));
ok("VWAP anchor at idx1", near(I.anchoredVwap(vwapKl, 1)[2], (2400 + 500) / 250, 1e-12));

/* ---------- Volume profile: two-row value-area fixture ---------- */
// Row volumes [1,2,3,10,4,2,1,1], POC idx3, total 24, 70% = 16.8.
// Two-row rule: up(4+2=6) > down(3+2=5) -> take rows 4,5 (acc 16);
// then down(5) > up(1+1=2) -> take rows 2,1 (acc 21 >= 16.8). VA = 1..5.
// (One-row-at-a-time expansion would give a different VA.)
{
  const [lo, hi] = I.valueAreaRange([1, 2, 3, 10, 4, 2, 1, 1], 3, 0.7);
  ok("VP two-row VA range", lo === 1 && hi === 5);
}
// End-to-end VP with candles pinned to single rows; brute-force check.
{
  const rowsVol = [1, 2, 3, 10, 4, 2, 1, 1];
  const kl = rowsVol.map((v, i) => ({
    time: i, open: i + 0.5, high: i + 0.5, low: i + 0.5, close: i + 0.5, volume: v * 100
  }));
  // pad range to exactly [0,8] with zero-volume extremes handled by rowSize
  const vp = I.volumeProfile(kl, 8, {});
  ok("VP fixture total preserved", near(vp.total, 2400, 1e-6));
  ok("VP fixture POC is max row", vp.pocIndex === 3 || near(vp.pocVolume, Math.max(...vp.bins.map(b => b.volume))));
  ok("VP fixture VAL<=POC<=VAH", vp.val <= vp.poc && vp.poc <= vp.vah);
  const vaVol = vp.bins.filter(b => b.inValueArea).reduce((a, b) => a + b.volume, 0);
  ok("VP fixture VA >= 70%", vaVol >= 0.7 * vp.total - 1e-9);
}
// Volume conservation + overlap distribution vs brute force
{
  const kl = [];
  let p = 100;
  for (let i = 0; i < 200; i++) {
    p *= 1 + Math.sin(i / 11) * 0.01;
    kl.push({ time: i, open: p, high: p * 1.02, low: p * 0.99, close: p * 1.005, volume: 50 + (i % 37) });
  }
  const vp = I.volumeProfile(kl, 30);
  ok("VP volume conserved", near(vp.total, kl.reduce((a, c) => a + c.volume, 0), 1e-6));
  // brute force one bin
  const bin = vp.bins[15];
  let brute = 0;
  for (const c of kl) {
    const overlap = Math.min(c.high, bin.high) - Math.max(c.low, bin.low);
    if (overlap > 0) brute += c.volume * overlap / (c.high - c.low);
  }
  ok("VP bin overlap brute-force", near(bin.volume, brute, 1e-9));
}
// Dual POC detection: two equal peaks separated by a valley
{
  const kl = [];
  const add = (price, vol) => kl.push({ time: kl.length, open: price, high: price, low: price, close: price, volume: vol });
  add(90, 10); add(95, 1000); add(100, 50); add(105, 950); add(110, 10);
  const vp = I.volumeProfile(kl, 21);
  ok("VP dualPoc detected", vp.dualPoc !== null && vp.dualPoc.volume >= 0.8 * vp.pocVolume);
}

/* ---------- TPO: constructed session fixture ---------- */
{
  // 4 half-hour periods, 1m candles; period highs/lows known.
  const kl = [];
  const periods = [[100.1, 101.9], [101.1, 103.9], [102.1, 104.9], [101.1, 102.9]]; // [low, high]
  periods.forEach(([lo, hi], pi) => {
    for (let m = 0; m < 30; m++) {
      kl.push({
        time: (pi * 30 + m) * 60000, open: lo, close: hi,
        high: hi, low: lo, volume: 10
      });
    }
  });
  const tpo = I.tpoProfile(kl, { periodMinutes: 30, rowSize: 1 });
  ok("TPO fixture periods", tpo.periods.length === 4 &&
    tpo.periods.map(p => p.letter).join("") === "ABCD");
  ok("TPO fixture high/low", near(tpo.high, 104.9) && near(tpo.low, 100) /* row-aligned */);
  ok("TPO fixture IB = first 2 periods", near(tpo.ib.low, 100.1) && near(tpo.ib.high, 103.9));
  // Row 102.5 touched by periods B(101-104),C(102-105),D(101-103) = 3 TPOs;
  // row 104.5 only by C = 1. POC must be a max-TPO row.
  const maxTpo = Math.max(...tpo.rows.map(r => r.tpo));
  ok("TPO fixture POC max TPO", tpo.rows[tpo.pocIndex].tpo === maxTpo);
  ok("TPO fixture total TPO", tpo.totalTpo === tpo.rows.reduce((a, r) => a + r.tpo, 0));
  ok("TPO fixture poor high false (single top)", tpo.poorHigh === false);
  // Naked POCs
  const naked = I.nakedPocs([
    { poc: 100, high: 105, low: 98, time: 1 },
    { poc: 110, high: 112, low: 106, time: 2 },
    { poc: 108, high: 111, low: 107, time: 3 }
  ]);
  ok("nakedPocs (100 unrevisited, 110 revisited, last always naked)",
    naked.length === 2 && naked[0].poc === 100 && naked[1].poc === 108);
}

/* ---------- Cipher B: deterministic fixture (Python-verified) ---------- */
{
  let price = 100;
  const kl = [];
  for (let i = 0; i < 120; i++) {
    const o = price;
    const c = o * (1 + Math.sin(i / 9) * 0.01 + Math.cos(i / 5) * 0.004);
    kl.push({ time: i, open: o, high: Math.max(o, c) * 1.003, low: Math.min(o, c) * 0.997, close: c, volume: 100 });
    price = c;
  }
  const cb = I.cipherB(kl);
  ok("CipherB wt1 warmup ends idx27", cb.wt1[26] === null && cb.wt1[27] !== null);
  ok("CipherB wt1[60] fixture", near(cb.wt1[60], -40.474819776824305, 1e-9));
  ok("CipherB wt1 last fixture", near(cb.wt1[119], -40.88532826099304, 1e-9));
  ok("CipherB wt2 last fixture", near(cb.wt2[119], -48.957761278338126, 1e-9));
  ok("CipherB moneyFlow last fixture (real formula)", near(cb.moneyFlow[119], -4.949282535055774, 1e-9));
  const dotIdx = cb.dots.map((d, i) => (d ? i + ":" + d : null)).filter(Boolean);
  ok("CipherB dots fixture", JSON.stringify(dotIdx) === JSON.stringify(["50:buy", "75:sell", "107:buy"]));
  // Every dot must be beyond +-53 (wt2), every beyond-zone cross dotted
  let dotsHonest = true;
  cb.dots.forEach((d, i) => {
    if (d === "buy" && !(cb.wt2[i] <= -53)) dotsHonest = false;
    if (d === "sell" && !(cb.wt2[i] >= 53)) dotsHonest = false;
  });
  ok("CipherB dots only beyond +-53", dotsHonest);
}

/* ---------- Median / rolling change ---------- */
ok("median [1,2,3,100] = 2.5", near(I.median([1, 2, 3, 100]), 2.5));
{
  // 1m candles: price 100 at T-60m open, 110 last close => +10% exact,
  // regardless of where the clock hour boundary falls.
  const now = Date.UTC(2027, 0, 1, 12, 37, 30);
  const kl = [];
  for (let m = 180; m >= 0; m--) {
    const t = Math.floor(now / 60000) * 60000 - m * 60000;
    const p = m === 60 ? 100 : m === 0 ? 110 : 105;
    kl.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 });
  }
  const rc = I.rollingChangeFromKlines(kl, 1, now);
  ok("rolling 1H exact-timestamp", rc && near(rc.changePct, 10, 1e-9) && rc.exact);
}

/* ---------- Swings / Fibonacci ---------- */
{
  // ZigZag: strong up leg then reversal > 2.5 ATR confirms the high.
  const kl = [];
  let p = 100;
  for (let i = 0; i < 60; i++) { p += i < 30 ? 1 : -1; kl.push({ time: i, open: p, high: p + 0.4, low: p - 0.4, close: p, volume: 1 }); }
  const piv = I.swingPivots(kl, { mode: "zigzag", atrMult: 2.5 });
  ok("zigzag alternates", piv.every((x, i) => i === 0 || x.type !== piv[i - 1].type));
  ok("zigzag confirmed high near peak", piv.some(x => x.type === "high" && x.confirmed && x.price > 128));
  ok("zigzag last unconfirmed", piv[piv.length - 1].confirmed === false);
  const fib = I.fibonacciLevels(piv.filter(x => x.confirmed).slice(-2).concat(piv.slice(-1)).slice(-2));
  ok("fib from pivots levels", fib.levels.length === 8 && fib.goldenPocket.low < fib.goldenPocket.high);
}

/* ---------- Data-layer honesty contracts (offline) ---------- */
{
  // OKX/Bybit candle normalizers must NOT invent takerBuy.
  const okx = A._internals.okxKline(["1700000000000", "100", "110", "90", "105", "12", "1200", "126000", "1"], "spot");
  ok("OKX kline takerBuy null", okx.takerBuy === null && okx.volume === 12);
  const okxSwap = A._internals.okxKline(["1700000000000", "100", "110", "90", "105", "120", "12", "126000", "1"], "futures");
  ok("OKX swap volume = base qty (volCcy)", okxSwap.volume === 12 && okxSwap.takerBuy === null);
  const bybit = A._internals.bybitKline(["1700000000000", "100", "110", "90", "105", "12", "1260"]);
  ok("Bybit kline takerBuy null", bybit.takerBuy === null);
  const bin = A._internals.binanceKline([1700000000000, "100", "110", "90", "105", "12", 0, "1260", 42, "7"]);
  ok("Binance kline takerBuy real", bin.takerBuy === 7);
  // 14 timeframes + venue mappings complete
  ok("14 timeframes", A.TIMEFRAMES.length === 14);
  ok("OKX bar map complete", A.TIMEFRAMES.every(tf => !!A._internals.OKX_BAR[tf]));
  ok("Bybit interval map (3d aggregated)", A.TIMEFRAMES.every(tf => tf === "3d" || !!A._internals.BYBIT_INTERVAL[tf]));
  // Aggregate 1d -> 3d preserves OHLCV
  const daily = [0, 1, 2, 3, 4, 5].map(i => ({
    time: i * 864e5, open: 100 + i, high: 110 + i, low: 90 + i, close: 105 + i,
    volume: 10, quoteVolume: 1000, trades: null, takerBuy: null
  }));
  const agg = A._internals.aggregateKlines(daily, 2592e5);
  ok("aggregate 3d groups", agg.length === 2 && agg[0].open === 100 && agg[0].close === 107 &&
    agg[0].high === 112 && agg[0].volume === 30 && agg[0].takerBuy === null);
  // Market-cap lookup incl. 1000PEPE-style contracts
  const caps = { PEPE: { marketCap: 5e9 }, BTC: { marketCap: 1e12 } };
  ok("marketCapFor 1000PEPE", A.marketCapFor(caps, "1000PEPEUSDT").marketCap === 5e9);
  ok("marketCapFor missing null", A.marketCapFor(caps, "NOPEUSDT") === null && A.marketCapFor(null, "BTCUSDT") === null);
}

/* ---------- Coherent demo dataset ---------- */
(async () => {
  A.setForceDemo(true);
  const [k1h, k15m, k1d, tick, dep, trades] = await Promise.all([
    A.klines("BTCUSDT", "1h", 50), A.klines("BTCUSDT", "15m", 50),
    A.klines("BTCUSDT", "1d", 50), A.ticker24("BTCUSDT"),
    A.depth("BTCUSDT", 10), A.aggTrades("BTCUSDT", 20)
  ]);
  const lastClose = k => k[k.length - 1].close;
  ok("demo labeled everywhere", [k1h, k15m, k1d, tick, dep, trades].every(r => r.source === "demo"));
  ok("demo same BTC price across TFs", Math.abs(lastClose(k15m) / lastClose(k1h) - 1) < 1e-6 &&
    Math.abs(lastClose(k1d) / lastClose(k1h) - 1) < 1e-6);
  ok("demo ticker = candle price", Math.abs(tick.lastPrice / lastClose(k1h) - 1) < 0.001);
  ok("demo depth mid = candle price", Math.abs(dep.mid / lastClose(k1h) - 1) < 0.001);
  ok("demo best bid/ask non-zero, ordered", dep.bestBid > 0 && dep.bestAsk > dep.bestBid);
  // 1000-candle request served in full (pagination contract, demo path)
  const k1000 = await A.klines("BTCUSDT", "4h", 1000);
  ok("klines limit 1000 honored", k1000.length === 1000);
  // All 14 TFs produce candles
  let allTf = true;
  for (const tf of A.TIMEFRAMES) {
    const k = await A.klines("ETHUSDT", tf, 30);
    if (k.length !== 30 || !k.every(c => c.high >= c.low && c.close > 0)) allTf = false;
  }
  ok("all 14 TFs produce valid demo candles", allTf);
  // aggTradesRange strictly inside window
  const end = Date.now(), start = end - 3600000;
  const range = await A.aggTradesRange("BTCUSDT", start, end);
  ok("aggTradesRange inside window, demo never complete (B-H4)", range.every(t => t.time >= start && t.time <= end) && range.complete === false && range.source === "demo");
  // rollingChange exact on demo path
  const rc = await A.rollingChange("BTCUSDT", 1);
  ok("rollingChange demo exact", rc.exact && isFinite(rc.changePct) && rc.source === "demo");
  A.setForceDemo(false);

  /* ---------- Exchanges: whale bubbles + empty-book contract ---------- */
  const bubbles = X.whaleBubbles([
    { price: 100, qty: 150000, time: 3600000 + 1000, isBuyerMaker: false },
    { price: 100, qty: 60000, time: 3600000 + 2000, isBuyerMaker: true },
    { price: 101, qty: 10, time: 3600000, isBuyerMaker: false },
    { price: 100, qty: 300000, time: 7200000, isBuyerMaker: true }
  ], 3600000, 20000000);
  ok("whaleBubbles $20M aggregation per price+candle", bubbles.length === 2 &&
    near(bubbles[0].usd, 21000000) && bubbles[0].count === 2 && bubbles[0].side === "buy" &&
    near(bubbles[1].usd, 30000000) && bubbles[1].side === "sell");
  ok("whaleBubbles $50M tier filter", X.whaleBubbles([
    { price: 100, qty: 150000, time: 0, isBuyerMaker: false }
  ], 3600000, 50000000).length === 0);
  // Crossed-book trim + stale filter primitives
  const binned = X._internals.binLevels(
    [{ bids: [[100, 1], [99, 2]], asks: [[101, 1]] }], "bids", 1, true);
  ok("binLevels sums/sorts", binned[0][0] === 100 && binned[1][1] === 2);


  /* ---------- v4.5.1 static honesty checks (UI copy/labels) ---------- */
  const fs = require("fs");
  const appSrc = fs.readFileSync(__dirname + "/../assets/app.js", "utf8");
  const toolsSrc = fs.readFileSync(__dirname + "/../assets/tools.js", "utf8");
  ok("B-H1 homepage no spot+perp merged claim",
    !appSrc.includes("Spot and perpetual resting size merged") &&
    appSrc.includes("aggregated spot depth"));
  ok("B-H2 previews pass futures opts object",
    !/klines\([^)]*,\s*"futures"\)/.test(appSrc) &&
    appSrc.includes('{ market: "futures" }'));
  ok("B-H3 hero fallback is futures, not spot-under-perp-label",
    appSrc.includes('A.depth(sym, 50, "futures")') &&
    appSrc.includes('A.ticker24(sym, "futures")'));
  ok("A6 null funding formatter exists and is used",
    toolsSrc.includes("const fmtFunding") &&
    (toolsSrc.match(/fmtFunding\(/g) || []).length >= 2);
  ok("B-M sector chip venue from actual source",
    toolsSrc.includes('S.source === "binance"') &&
    !toolsSrc.includes('"bybit-perps": "Bybit perps"'));
  ok("B-M snapshot never LIVE",
    toolsSrc.includes("S.tickerStale || S.showingCache"));
  ok("B-H1 tools label aggregated spot ladder/DOM",
    toolsSrc.includes("Aggregated spot depth ladder") &&
    toolsSrc.includes("aggregated spot ladder"));
  ok("Coin Report taker label is UTC-day, not 24H",
    toolsSrc.includes("Taker buys (UTC day so far)") &&
    !toolsSrc.includes('kpi("24H taker buys"'));

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log("ERROR", e); process.exit(1); });
