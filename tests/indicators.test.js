const I = require("../assets/indicators.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-6) => a !== null && a !== undefined && Math.abs(a - b) < eps;

// Position size: $5000, 1% risk, 2% stop -> $50 risk, $2500 position
let r = I.positionSize(5000, 1, 2);
ok("positionSize risk", near(r.riskUsd, 50));
ok("positionSize position", near(r.positionUsd, 2500));
ok("positionSize zero guard", I.positionSize(0, 1, 2).positionUsd === 0);
ok("positionSize stop guard", I.positionSize(5000, 1, 0).positionUsd === 0);
const rp = I.positionSizeFromPrices({ portfolio: 5000, riskPct: 1, entry: 100, stop: 98, leverage: 5 });
ok("positionSizeFromPrices qty", near(rp.qty, 25));
ok("positionSizeFromPrices margin", near(rp.marginUsd, 500));

// EMA: TradingView SMA seeding, null warmup (v4 fix)
const emaConst = I.ema([5, 5, 5, 5, 5, 5], 3);
ok("ema warmup null", emaConst[0] === null && emaConst[1] === null);
ok("ema constant after seed", emaConst.slice(2).every(v => near(v, 5)));
ok("ema moves up", I.ema([1, 1, 1, 10], 3).pop() > 1);
ok("ema seed = SMA", near(I.ema([10, 11, 12, 11, 13], 5)[4], 11.4));

// SMA null warmup
const sma3 = I.sma([1, 2, 3, 4], 3);
ok("sma warmup null", sma3[0] === null && sma3[1] === null && near(sma3[2], 2) && near(sma3[3], 3));

// RSI: strictly rising -> 100, strictly falling -> 0, null warmup (no fake 50)
const up = Array.from({ length: 40 }, (_, i) => 100 + i), down = Array.from({ length: 40 }, (_, i) => 200 - i);
ok("rsi up = 100", near(I.rsi(up, 14).pop(), 100));
ok("rsi down = 0", near(I.rsi(down, 14).pop(), 0));
ok("rsi length", I.rsi(up, 14).length === up.length);
ok("rsi warmup null", I.rsi(up, 14).slice(0, 14).every(v => v === null));
ok("rsi flat = 50 after warmup", near(I.rsi(new Array(30).fill(7), 14).pop(), 50));

// ATR Wilder: constant TR -> ATR = TR after warmup
const flatTr = Array.from({ length: 30 }, () => ({ high: 11, low: 9, close: 10, volume: 1 }));
ok("atr warmup null", I.atr(flatTr, 14)[12] === null);
ok("atr constant TR", near(I.atr(flatTr, 14).pop(), 2));

// OBV accumulates signed volume
const k = [{ close: 10, volume: 5 }, { close: 11, volume: 7 }, { close: 10, volume: 3 }];
ok("obv", JSON.stringify(I.obv(k)) === JSON.stringify([0, 7, 4]));

// Anchored VWAP of single-price candles = that price; null before anchor
const flat = Array.from({ length: 10 }, () => ({ high: 12, low: 8, close: 10, volume: 100 }));
ok("vwap flat", near(I.anchoredVwap(flat, 0).pop(), 10));
ok("vwap null before anchor", I.anchoredVwap(flat, 5)[4] === null && near(I.anchoredVwap(flat, 5)[5], 10));

// Volume profile: POC inside range, VAL <= POC <= VAH, HVN/LVN/dualPoc fields
const kl = Array.from({ length: 100 }, (_, i) => { const p = 100 + Math.sin(i / 6) * 8; return { high: p + 1, low: p - 1, close: p, volume: 100 + ((i * 37) % 50) }; });
const vp = I.volumeProfile(kl, 40);
ok("vp poc in range", vp.poc > 90 && vp.poc < 110);
ok("vp val<=poc<=vah", vp.val <= vp.poc && vp.poc <= vp.vah);
ok("vp bins", vp.bins.length === 40);
ok("vp hvn/lvn arrays", Array.isArray(vp.hvn) && Array.isArray(vp.lvn));
ok("vp buy/sell unknown without takerBuy", vp.buySellKnown === false && vp.bins[0].buyVolume === null);
const vpKnown = I.volumeProfile(kl.map(c => ({ ...c, takerBuy: c.volume * 0.6 })), 40);
ok("vp buy/sell known with takerBuy", vpKnown.buySellKnown === true &&
  near(vpKnown.bins.reduce((a, b) => a + b.buyVolume, 0), kl.reduce((a, c) => a + c.volume * 0.6, 0), 1e-6));

// Fibonacci: pivot-based swingLevels + fibonacciLevels golden pocket
const fib = I.swingLevels(kl.concat([{ high: 130, low: 120, close: 128, volume: 10 }]));
ok("fib levels count", fib.levels.length === 8);
ok("fib golden pocket in range", fib.goldenPocket.low < fib.goldenPocket.high &&
  fib.goldenPocket.high <= fib.high && fib.goldenPocket.low >= fib.low);
const fib2 = I.fibonacciLevels({ high: 200, low: 100, direction: "up" });
ok("fib 61.8 level", near(fib2.levels.find(l => l.ratio === 0.618).price, 138.2));
ok("fib golden pocket band", near(fib2.goldenPocket.low, 135) && near(fib2.goldenPocket.high, 138.2));

// Swing pivots: fractal high/low detection
const pivKl = [10, 11, 13, 11, 10, 9, 11, 12].map((p, i) => ({ time: i, high: p + 0.5, low: p - 0.5, close: p, volume: 1 }));
const piv = I.swingPivots(pivKl, { left: 2, right: 2 });
ok("pivot high found", piv.some(p => p.type === "high" && p.index === 2));
ok("pivot low found", piv.some(p => p.type === "low" && p.index === 5));

// Cipher B / WaveTrend: aligned arrays, null warmup, dots only beyond +-53
const wt = I.waveTrend(kl);
ok("wavetrend lengths", wt.wt1.length === kl.length && wt.wt2.length === kl.length);
ok("wavetrend finite where present", wt.wt1.every(v => v === null || Number.isFinite(v)));
ok("wavetrend warmup null", wt.wt1[0] === null);
const cb = I.cipherB(kl);
ok("cipherB moneyFlow warmup 59 null", cb.moneyFlow[58] === null && cb.moneyFlow[59] !== null);
ok("cipherB dots aligned", cb.dots.length === kl.length &&
  cb.dots.every(d => d === null || d === "buy" || d === "sell"));

// TPO profile: letters, POC/VA, IB
const tpoKl = [];
for (let i = 0; i < 120; i++) {
  const p = 100 + Math.sin(i / 10) * 3;
  tpoKl.push({ time: i * 60000, open: p, high: p + 0.6, low: p - 0.6, close: p + 0.1, volume: 10 });
}
const tpo = I.tpoProfile(tpoKl, { periodMinutes: 30, rows: 20 });
ok("tpo periods = 4", tpo.periods.length === 4);
ok("tpo letters", tpo.periods.map(p => p.letter).join("") === "ABCD");
ok("tpo poc in range", tpo.poc >= tpo.low && tpo.poc <= tpo.high);
ok("tpo ib present", tpo.ib && tpo.ib.high >= tpo.ib.low);
ok("tpo val<=poc<=vah", tpo.val <= tpo.poc && tpo.poc <= tpo.vah);

// CVD + bar stats: null delta when takerBuy unknown
const cvd = I.cvdFromTrades([
  { price: 100, qty: 2, time: 1, isBuyerMaker: false },
  { price: 100, qty: 1, time: 2, isBuyerMaker: true }
]);
ok("cvd usd", near(cvd.cvd, 100) && near(cvd.buyVolume, 200) && near(cvd.sellVolume, 100));
const bs = I.barStats([{ time: 0, open: 1, high: 2, low: 1, close: 2, volume: 100, takerBuy: null }]);
ok("barStats delta null unknown", bs[0].delta === null && bs[0].deltaPct === null);
const bs2 = I.barStats([{ time: 0, open: 1, high: 2, low: 1, close: 2, volume: 100, takerBuy: 70 }]);
ok("barStats delta", near(bs2[0].delta, 40) && near(bs2[0].deltaPct, 40));

// Median: true median for even counts (v4 fix)
ok("median even", near(I.median([1, 2, 3, 100]), 2.5));
ok("median odd", near(I.median([3, 1, 2]), 2));
ok("median empty null", I.median([]) === null);

// Cap-weighted mean caps whale coin at 20%
const skewed = [{ w: 1000, h1: 50 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }];
ok("capWeightedMean caps whale", I.capWeightedMean(skewed, "h1") < 20 && I.capWeightedMean(skewed, "h1") > 9);

// Confluence score counts trues
ok("confluenceScore", I.confluenceScore([true, false, true, true]) === 3);

/* v4.4 regression: confluence vote directions (fresh comparison found
   price below yearly VWAP voting bullish via stale weekly close). */
{
  const below = I.confluenceChecks({ price: 46656, ema200: 47000,
    obv: 90, obvEma: 100, rsi: 42, vwap: 47514 });
  ok("price below VWAP votes bearish", below[3] === false);
  ok("price below EMA200 votes bearish", below[0] === false);
  ok("OBV below its EMA votes bearish", below[1] === false);
  ok("RSI under 50 votes bearish", below[2] === false);
  ok("all-bearish row scores 0", I.confluenceScore(below) === 0);
  const above = I.confluenceChecks({ price: 48000, ema200: 47000,
    obv: 110, obvEma: 100, rsi: 58, vwap: 47514 });
  ok("all-bullish row scores 4", I.confluenceScore(above) === 4);
  const missing = I.confluenceChecks({ price: 48000, ema200: null,
    obv: null, obvEma: null, rsi: null, vwap: null });
  ok("missing inputs never vote bullish", I.confluenceScore(missing) === 0);
}


/* v4.5.1 audit A9: monotonic series must not manufacture Cipher B
   crosses/dots from float noise (1e-9 deadband). */
{
  const up = Array.from({ length: 300 }, (_, i) => {
    const c = 100 + i;
    return { time: i, open: c - 0.5, high: c + 0.5, low: c - 0.5, close: c, volume: 10 };
  });
  const down = Array.from({ length: 300 }, (_, i) => {
    const c = 400 - i;
    return { time: i, open: c + 0.5, high: c + 0.5, low: c - 0.5, close: c, volume: 10 };
  });
  const cbUp = I.cipherB(up), cbDown = I.cipherB(down);
  ok("A9 monotonic up: no spurious dots", cbUp.dots.every(d => d === null));
  ok("A9 monotonic down: no spurious dots", cbDown.dots.every(d => d === null));
  ok("A9 monotonic: no noise crosses in tail",
    cbUp.crosses.every(x => x.index < 60) && cbDown.crosses.every(x => x.index < 60));
}
/* v4.5.1 audit A10: CVD points after an unknown taker bar stay null. */
{
  const kl2 = [
    { time: 0, close: 100, volume: 10, takerBuy: 7 },
    { time: 1, close: 100, volume: 10, takerBuy: null },
    { time: 2, close: 100, volume: 10, takerBuy: 8 },
    { time: 3, close: 100, volume: 10, takerBuy: 5 }
  ];
  const cvd = I.cvdFromKlines(kl2);
  ok("A10 CVD before gap accumulates", cvd.points[0].cvd === 4);
  ok("A10 CVD unknown bar null", cvd.points[1].delta === null && cvd.points[1].cvd === null);
  ok("A10 CVD after gap stays null, delta known",
    cvd.points[2].delta === 6 && cvd.points[2].cvd === null &&
    cvd.points[3].cvd === null && cvd.complete === false && cvd.cvd === null);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
