const I = require("../assets/indicators.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

// Position size: $5000, 1% risk, 2% stop -> $50 risk, $2500 position
let r = I.positionSize(5000, 1, 2);
ok("positionSize risk", near(r.riskUsd, 50));
ok("positionSize position", near(r.positionUsd, 2500));
ok("positionSize zero guard", I.positionSize(0, 1, 2).positionUsd === 0);
ok("positionSize stop guard", I.positionSize(5000, 1, 0).positionUsd === 0);

// EMA of constant series is constant; EMA reacts toward new value
ok("ema constant", I.ema([5,5,5,5], 3).every(v => near(v, 5)));
ok("ema moves up", I.ema([1,1,1,10], 3).pop() > 1);

// RSI: strictly rising -> 100, strictly falling -> near 0, flat-ish mid
const up = Array.from({length:40},(_,i)=>100+i), down = Array.from({length:40},(_,i)=>200-i);
ok("rsi up = 100", near(I.rsi(up,14).pop(), 100));
ok("rsi down low", I.rsi(down,14).pop() < 5);
ok("rsi length", I.rsi(up,14).length === up.length);

// OBV accumulates signed volume
const k = [{close:10,volume:5},{close:11,volume:7},{close:10,volume:3}];
ok("obv", JSON.stringify(I.obv(k)) === JSON.stringify([0,7,4]));

// Anchored VWAP of single-price candles = that price
const flat = Array.from({length:10},()=>({high:12,low:8,close:10,volume:100}));
ok("vwap flat", near(I.anchoredVwap(flat,0).pop(), 10));

// Volume profile: POC inside range, VAL <= POC <= VAH, value area ~70%
const kl = Array.from({length:100},(_,i)=>{const p=100+Math.sin(i/6)*8;return{high:p+1,low:p-1,close:p,volume:100+((i*37)%50)};});
const vp = I.volumeProfile(kl, 40);
ok("vp poc in range", vp.poc > 90 && vp.poc < 110);
ok("vp val<=poc<=vah", vp.val <= vp.poc && vp.poc <= vp.vah);
ok("vp bins", vp.bins.length === 40);

// Fibonacci: up-swing levels descend from high to low, 61.8% between
const fib = I.swingLevels(kl.concat([{high:130,low:120,close:128,volume:10}]));
ok("fib high", near(fib.high, 130));
ok("fib levels count", fib.levels.length === 8);
ok("fib golden pocket in range", fib.levels[5].price < fib.high && fib.levels[5].price > fib.low);

// WaveTrend returns aligned arrays, finite
const wt = I.waveTrend(kl);
ok("wavetrend lengths", wt.wt1.length === kl.length && wt.wt2.length === kl.length);
ok("wavetrend finite", wt.wt1.every(Number.isFinite));

// Confluence score counts trues
ok("confluenceScore", I.confluenceScore([true,false,true,true]) === 3);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
