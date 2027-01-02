/* Sector mapping + sector math (imports the real implementations). */
const sectors = require("../assets/sectors-data.js");
const I = require("../assets/indicators.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

ok("26 sectors", sectors.length === 26);
const total = sectors.reduce((a, s) => a + s.coins.length, 0);
ok("1000+ coins mapped (" + total + ")", total >= 1000);
const seen = new Set(); let dup = 0;
for (const s of sectors) for (const c of s.coins) { if (seen.has(c.s)) dup++; seen.add(c.s); }
ok("no duplicate tickers", dup === 0);
ok("all weights positive", sectors.every(s => s.coins.every(c => c.w > 0 && isFinite(c.w))));
ok("tickers are base symbols", sectors.every(s => s.coins.every(c => /^[A-Z0-9]+$/.test(c.s))));
ok("every sector has 10+ coins", sectors.every(s => s.coins.length >= 10));
ok("no stablecoins mapped", !seen.has("USDT") && !seen.has("USDC") && !seen.has("DAI"));
ok("BTC in Layer 1, sorted by weight desc",
  sectors[0].coins[0].s === "BTC" &&
  sectors.every(s => s.coins.every((c, i) => i === 0 || s.coins[i - 1].w >= c.w)));

// v4.5 taxonomy: TradFi = tokenized equities/ETFs already in the map
// (xStocks *X, Backed *B, Ondo *ON). Fan Token deliberately absent:
// only one genuine fan token (CHZ) is mapped.
const tradfi = sectors.find(s => s.name === "TradFi");
const sectorOf = sym => (sectors.find(s => s.coins.some(c => c.s === sym)) || {}).name;
ok("TradFi sector exists with 17 coins", !!tradfi && tradfi.coins.length === 17);
ok("TradFi holds the tokenized equities/ETFs",
  ["NVDAB", "NVDAX", "NVDAON", "TSLAX", "GOOGLX", "SPYX", "SPYON", "QQQX", "QQQON",
   "CRCLB", "CRCLX", "CRCLON", "MSTRX", "IVVON", "MAG7XON", "BLKGRWON", "GOOGLB"]
    .every(sym => sectorOf(sym) === "TradFi"));
ok("gold/T-bills stay in RWA, not TradFi",
  sectorOf("XAUT") === "RWA" && sectorOf("PAXG") === "RWA" && sectorOf("BUIDL") === "RWA");
ok("no Fan Token sector padded from one coin (CHZ stays NFT & Metaverse)",
  !sectors.some(s => /fan/i.test(s.name)) && sectorOf("CHZ") === "NFT & Metaverse");
ok("total mapped unchanged by the split (1,092)", total === 1092);

// Real cap-weighted implementation (indicators.js), 20% per-coin cap
const skewed = [{ w: 1000, h1: 50 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }];
const cw = I.capWeightedMean(skewed, "h1", 0.2);
ok("cap-weighted caps whale coin (~10 = 20% of 50)", cw < 20 && near(cw, 10, 1e-6));
ok("cap-weighted equal weights = mean",
  near(I.capWeightedMean([{ w: 1, v: 2 }, { w: 1, v: 4 }], "v"), 3));
ok("cap-weighted ignores null values",
  near(I.capWeightedMean([{ w: 1, v: 2 }, { w: 5, v: null }], "v"), 2));

// True median for sector aggregation (even-count bug fixed in v4)
ok("median even count", near(I.median([1, 2, 3, 100]), 2.5));
ok("median ignores nulls", near(I.median([null, 1, 3]), 2));

// v4.1 compact-terminal guards (static: tools.js is a browser IIFE).
// The sector region must stay compact, progressive, cached and on a
// 60s refresh; aggregation maths above is unchanged.
const fs = require("fs");
const toolsSrc = fs.readFileSync(__dirname + "/../assets/tools.js", "utf8");
const secRegion = toolsSrc.slice(toolsSrc.indexOf("5. SECTOR SCREENER"),
  toolsSrc.indexOf("6. RSI SCREENER"));
ok("sector: no big KPI cards above table", !secRegion.includes('class="kpis"'));
ok("sector: 60s auto-refresh", secRegion.includes("S.lastUpdate + 60000") &&
  secRegion.includes('["60s", "Auto-refresh"]') &&
  !secRegion.includes("300000"));
ok("sector: cached snapshot paint (localStorage)",
  secRegion.includes("fft_sector_screener_v1_") &&
  secRegion.includes("paintCache(S.market)"));
ok("sector: progressive 24H-first paint + scan concurrency 24",
  secRegion.includes("concurrency: 24") &&
  secRegion.indexOf("renderData(); /* 24H table paints now") <
    secRegion.indexOf("await scan(mapped"));
ok("sector: majors + rotation strips present",
  secRegion.includes('"BTC", "ETH", "BNB", "SOL", "XRP"') &&
  secRegion.includes("Rotating in") && secRegion.includes("Rotating out"));
ok("sector: simulated fallback stays labeled",
  secRegion.includes("● SIMULATED") && secRegion.includes("simulated data</b>"));
ok("sector: coin claim matches shipped map (1,092)",
  secRegion.includes('"1,092", "Coins mapped"') &&
  !secRegion.includes("1,000+"));
ok("sector: sector-count claims match shipped map (26)",
  secRegion.includes('"26", "Sectors"') && secRegion.includes("26 sectors") &&
  !toolsSrc.includes("25 sectors") && !toolsSrc.includes('"25", "Sectors"'));
ok("sector: refresh timer uses every() teardown",
  secRegion.includes("every(el, 1000,"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
