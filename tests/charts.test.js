const C = require("../assets/charts.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/* niceTicks: covers range, uniform 1/2/5 steps, ascending */
let t = C.niceTicks(97412, 99180, 6);
ok("ticks cover min", t[0] <= 97412);
ok("ticks cover max", t[t.length - 1] >= 99180);
ok("ticks ascending", t.every((v, i) => i === 0 || v > t[i - 1]));
ok("ticks uniform step", t.every((v, i) => i < 2 || near(v - t[i - 1], t[1] - t[0], 1e-6)));
t = C.niceTicks(-53, 53, 6);
ok("ticks symmetric cover", t[0] <= -53 && t[t.length - 1] >= 53);
ok("ticks flat range", C.niceTicks(100, 100).length >= 2);
ok("tickStep 1/2/5", [1, 2, 5, 10, 20, 50, 0.5, 0.02].includes(C.tickStep(47, 5)) || C.tickStep(47, 5) === 10);

/* domain: contains data, zero option, padding, flat guard */
let d = C.domain([10, 20, 15]);
ok("domain contains", d[0] < 10 && d[1] > 20);
d = C.domain([5, 9], { zero: true });
ok("domain zero", d[0] <= 0 && d[1] > 9);
d = C.domain([7, 7, 7]);
ok("domain flat", d[0] < 7 && d[1] > 7);
d = C.domain([1, 2], { include: [53, -53] });
ok("domain include hlines", d[0] < -53 && d[1] > 53);

/* linearScale endpoints + inversion (price axis: high price = small y) */
const y = C.linearScale(0, 100, 300, 0);
ok("scale lo", near(y(0), 300));
ok("scale hi", near(y(100), 0));
ok("scale mid", near(y(50), 150));
ok("scale inverted order", y(90) < y(10));

/* formatting: small coins keep precision, big prices stay clean */
ok("fmtPrice BTC", C.fmtPrice(97412.5) === "97,413" || C.fmtPrice(97412.5) === "97,412");
ok("fmtPrice XRP", C.fmtPrice(2.3456) === "2.35");
ok("fmtPrice PEPE", C.fmtPrice(0.00001842) === "0.00001842");
ok("fmtPrice invalid", C.fmtPrice(NaN) === "—");
ok("fmtCompact M", C.fmtCompact(1234567) === "1.23M");
ok("fmtCompact neg k", C.fmtCompact(-2500) === "-2.5k");
ok("fmtCompact small", C.fmtCompact(42) === "42");

/* time ticks: endpoints included, unique, in range */
let idx = C.timeTickIndices(110, 6);
ok("time ticks endpoints", idx[0] === 0 && idx[idx.length - 1] === 109);
ok("time ticks count", idx.length === 6);
ok("time ticks single", JSON.stringify(C.timeTickIndices(1)) === "[0]");

/* alignToWindow: right-alignment (the overlay misalignment bug) */
ok("align longer", JSON.stringify(C.alignToWindow([1, 2, 3, 4, 5], 3)) === "[3,4,5]");
ok("align shorter pads left", JSON.stringify(C.alignToWindow([4, 5], 4)) === "[null,null,4,5]");
ok("align exact", JSON.stringify(C.alignToWindow([1, 2], 2)) === "[1,2]");

/* candleLayout: geometry inside plot, up/down semantics, wick spans body */
const plot = { x: 6, y: 22, w: 600, h: 260 };
const kl = [
  { open: 100, high: 110, low: 95, close: 108 },   // up
  { open: 108, high: 112, low: 98, close: 99 },   // down
  { open: 99, high: 99, low: 99, close: 99 }      // doji/flat
];
const yy = C.linearScale(90, 115, plot.y + plot.h, plot.y);
const g = C.candleLayout(kl, plot, yy);
ok("candle up flag", g[0].up === true && g[1].up === false);
ok("candle body within wick", g.every(c => c.top >= c.wickTop - 1e-9 && c.top + c.height <= c.wickBot + 1));
ok("candle x inside plot", g.every(c => c.x >= plot.x && c.x + c.w <= plot.x + plot.w));
ok("candle centers ordered", g[0].cx < g[1].cx && g[1].cx < g[2].cx);
ok("doji min height", g[2].height >= 1);

/* cumulativeDepth: monotone, sums correctly */
const cum = C.cumulativeDepth([[100, 1.5], [99, 2], [98, 0.5]]);
ok("cum sums", near(cum[2].cum, 4) && cum[0].cum < cum[1].cum && cum[1].cum < cum[2].cum);

/* profileLayout: bars share candle price scale (POC bin aligns with price) */
const bins = [
  { price: 95, low: 90, high: 100, volume: 10 },
  { price: 105, low: 100, high: 110, volume: 40 }
];
const bars = C.profileLayout(bins, plot, yy, 120);
ok("profile widest = max", near(bars[1].w, 120));
ok("profile y aligns price", near(bars[1].yTop, yy(110)) && near(bars[0].yTop, yy(100)));
ok("profile heights positive", bars.every(b => b.height >= 1));

/* nearestIndex clamps */
ok("nearest left clamp", C.nearestIndex(-50, plot, 10) === 0);
ok("nearest right clamp", C.nearestIndex(9999, plot, 10) === 9);
ok("nearest middle", C.nearestIndex(plot.x + plot.w / 2, plot, 10) === 5);

/* ---- v4 geometry: label de-collision (QA: POC/VAH/VAL + zone labels) ---- */
let centers = C.deCollideLabels([{ y: 100, h: 16 }, { y: 104, h: 16 }, { y: 108, h: 16 }], 2, 8, 400);
ok("decollide separates", centers[1] - centers[0] >= 18 && centers[2] - centers[1] >= 18);
ok("decollide keeps order", centers[0] < centers[1] && centers[1] < centers[2]);
centers = C.deCollideLabels([{ y: 390, h: 16 }, { y: 394, h: 16 }, { y: 398, h: 16 }], 2, 8, 400);
ok("decollide clamps bottom", centers.every(c => c + 8 <= 400 + 1e-9));
ok("decollide clamps top", C.deCollideLabels([{ y: 2, h: 16 }], 2, 8, 400)[0] >= 16);
centers = C.deCollideLabels([{ y: 50, h: 16 }, { y: 200, h: 16 }], 2, 8, 400);
ok("decollide leaves spread labels", centers[0] === 50 && centers[1] === 200);
ok("decollide empty", C.deCollideLabels([], 2, 0, 100).length === 0);

/* axis gutter is measured, never clips the widest label */
const measure = s => s.length * 6.6;
ok("gutter fits widest", C.axisGutter(["97,413", "100,000"], measure, 52, 104) >= measure("100,000") + 14);
ok("gutter min", C.axisGutter(["1"], measure, 52, 104) === 52);
ok("gutter max clamp", C.axisGutter(["x".repeat(40)], measure, 52, 104) === 104);

/* x labels clamped inside canvas */
ok("clamp left", C.clampLabelX(0, 60, 6, 600) === 36);
ok("clamp right", C.clampLabelX(600, 60, 6, 600) === 570);
ok("clamp middle untouched", C.clampLabelX(300, 60, 6, 600) === 300);

/* candle domain: near levels included, far levels off-chart (QA: floating
   entry/stop lines leaving top third empty) */
const kl2 = [{ high: 110, low: 90 }, { high: 112, low: 95 }];
let cd = C.candleDomain(kl2, [115, 200, 40]);
ok("domain includes near level", cd.max > 115);
ok("domain excludes far levels", cd.max < 140 && cd.min > 70);
ok("offChart reported", cd.offChart.includes(200) && cd.offChart.includes(40) && !cd.offChart.includes(115));
cd = C.candleDomain(kl2, []);
ok("domain no levels", cd.min < 90 && cd.max > 112 && cd.offChart.length === 0);

/* footprint row step is a 1/2/5 step near the target row count */
const step = C.niceRowStep(2000, 25);
ok("row step 1/2/5", [20, 50, 100].includes(step));
ok("row count sane", 2000 / step >= 12 && 2000 / step <= 60);

/* diagonal imbalances + stacked runs (>=3 consecutive) */
const cell = (buy, sell) => ({ buy, sell });
const grid = [[
  cell(10, 100),   // row0
  cell(400, 90),   // row1 buy imb: 400 >= 3*100 (sell below)
  cell(300, 80),   // row2 buy imb: 300 >= 3*90
  cell(260, 70),   // row3 buy imb: 260 >= 3*80
  cell(50, 60),    // row4 none
  cell(10, 500),   // row5 sell imb: 500 >= 3*50? buy above is row6=10 -> yes
  cell(10, 20)
]];
let imb = C.imbalanceRuns(grid, 3);
ok("buy imbalances diagonal", imb.buyImb.has("0:1") && imb.buyImb.has("0:2") && imb.buyImb.has("0:3"));
ok("no false buy imb", !imb.buyImb.has("0:4"));
ok("sell imbalance diagonal", imb.sellImb.has("0:5"));
ok("stacked run found", imb.stacks.length === 1 && imb.stacks[0].side === "buy" &&
  imb.stacks[0].from === 1 && imb.stacks[0].to === 3);
imb = C.imbalanceRuns([[cell(100, 100), cell(100, 100), cell(100, 100)]], 3);
ok("balanced = no imbalances", imb.buyImb.size === 0 && imb.sellImb.size === 0 && imb.stacks.length === 0);

/* profile buy/sell split widths */
const split = C.profileLayout([{ price: 100, low: 95, high: 105, volume: 40, buyVolume: 30, sellVolume: 10 }], plot, yy, 120);
ok("profile split widths", near(split[0].buyW, 90) && near(split[0].sellW, 30) && near(split[0].w, 120));

/* legend wrapping */
const rows = C.legendRows(
  [{ label: "EMA 50" }, { label: "Anchored VWAP daily" }, { label: "Anchored VWAP weekly" }, { label: "Volume profile" }],
  s => s.length * 6.2, 320);
ok("legend wraps", rows.length >= 2);
ok("legend rows fit", rows.every(r => r.reduce((a, it) => Math.max(a, it.x + it.w), 0) <= 320 + 19));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
