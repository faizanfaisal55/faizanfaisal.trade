/* Drawing tools (36) geometry/state + heatmap archive logic.
   Imports the real implementations from assets/drawings.js; static
   checks pin the tools.js wiring (toolbar, persistence, archive). */
const D = require("../assets/drawings.js");
const fs = require("fs");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/* ---- catalog: honest count, grouped, every tool placeable ---- */
ok("36 drawing tools", D.TOOLS.length === 36);
ok("tool ids unique", new Set(D.TOOLS.map(t => t.id)).size === 36);
ok("5 groups, all tools grouped + hinted",
  D.GROUPS.length === 5 && D.TOOLS.every(t => D.GROUPS.includes(t.group) && t.label && t.hint));
ok("group sizes 8/11/7/5/5",
  JSON.stringify(D.GROUPS.map(g => D.TOOLS.filter(t => t.group === g).length)) === "[8,11,7,5,5]");
ok("anchor counts sane", D.TOOLS.every(t => [1, 2, 3, "multi", "free"].includes(t.pts)));
["trendline", "ray", "extended", "hline", "hray", "vline", "cross", "infoline",
 "channel", "regression", "pitchfork", "rect", "ellipse", "triangle", "arc",
 "curve", "path", "brush", "highlighter", "fib", "fibext", "fibtime", "fibfan",
 "fibarcs", "gannfan", "gannbox", "measure", "daterange", "pricerange",
 "longpos", "shortpos", "text", "callout", "pricelabel", "arrow", "marker"]
  .forEach(id => ok("tool exists: " + id, !!D.TOOL_BY_ID[id]));

/* ---- fib maths (known answers) ---- */
const up = D.fibRetracement({ t: 0, p: 100 }, { t: 10, p: 200 });
ok("fib up 0% = swing end", near(up[0].p, 200));
ok("fib up 61.8% = 138.2", near(up.find(l => l.r === 0.618).p, 138.2, 1e-9));
ok("fib up 100% = swing start", near(up[up.length - 1].p, 100));
const dn = D.fibRetracement({ t: 0, p: 200 }, { t: 10, p: 100 });
ok("fib down 61.8% = 161.8", near(dn.find(l => l.r === 0.618).p, 161.8, 1e-9));
const ext = D.fibExtension({ t: 0, p: 100 }, { t: 1, p: 200 }, { t: 2, p: 150 });
ok("fib ext 100% = c + impulse = 250", near(ext.find(l => l.r === 1).p, 250));
ok("fib ext 161.8% = 311.8", near(ext.find(l => l.r === 1.618).p, 311.8, 1e-9));
const tz = D.fibTimeZones({ t: 1000, p: 1 }, { t: 2000, p: 1 });
ok("fib time zones 0,1,2,3,5..34 units",
  tz.map(z => (z.t - 1000) / 1000).join(",") === "0,1,2,3,5,8,13,21,34");
const fan = D.fibFan({ t: 0, p: 100 }, { t: 10, p: 200 });
ok("fib fan through 50% retrace at end time",
  near(fan.find(f => f.r === 0.5).through.p, 150) && fan[0].through.t === 10);

/* ---- channel / pitchfork geometry ---- */
const ch = D.channelLines({ t: 0, p: 100 }, { t: 10, p: 110 }, { t: 2, p: 90 });
ok("channel edge2 parallel through 3rd point",
  ch.edge2[0].p === 90 && ch.edge2[1].t === 12 && ch.edge2[1].p === 100);
ok("channel midline halfway", ch.mid[0].p === 95 && ch.mid[1].p === 105);
const pf = D.pitchforkLines({ t: 0, p: 100 }, { t: 10, p: 120 }, { t: 10, p: 80 });
ok("pitchfork median through midpoint of b,c",
  near(pf.median[1].t, 20) && near(pf.median[1].p, 100));
ok("pitchfork tines parallel to median",
  near(pf.tineB[1].p - pf.tineB[0].p, pf.tineC[1].p - pf.tineC[0].p));

/* ---- regression channel: exact fit + honest refusal ---- */
const lineCandles = Array.from({ length: 10 }, (_, i) =>
  ({ time: i * 60000, close: 100 + i * 2 }));
const reg = D.regressionChannel(lineCandles, 0, 9 * 60000);
ok("regression exact line slope/intercept/sigma",
  reg && near(reg.slope * 60000, 2, 1e-9) && near(reg.at(0), 100) && near(reg.sigma, 0, 1e-9));
ok("regression counts only in-range closes", reg.n === 10 &&
  D.regressionChannel(lineCandles, 2 * 60000, 5 * 60000).n === 4);
ok("regression refuses <3 closes (no fake fit)",
  D.regressionChannel(lineCandles, 0, 60000) === null &&
  D.regressionChannel([], 0, 1) === null);
const noisy = [100, 102, 101, 103, 102].map((c, i) => ({ time: i * 60000, close: c }));
const reg2 = D.regressionChannel(noisy, 0, 4 * 60000);
ok("regression sigma > 0 on noisy closes", reg2 && reg2.sigma > 0.4 && reg2.sigma < 0.9);

/* ---- generic geometry ---- */
ok("distToSegment perpendicular", near(D.distToSegment(5, 3, 0, 0, 10, 0), 3));
ok("distToSegment clamps to endpoint", near(D.distToSegment(-4, 0, 0, 0, 10, 0), 4));
const rect = { x: 0, y: 0, w: 100, h: 100 };
const ray = D.clipLine({ x: 10, y: 50 }, { x: 20, y: 50 }, rect, "ray");
ok("ray clips at right edge, starts at anchor", ray[0].x === 10 && near(ray[1].x, 100));
const extLine = D.clipLine({ x: 40, y: 50 }, { x: 60, y: 50 }, rect, "line");
ok("extended line spans full width", near(extLine[0].x, 0) && near(extLine[1].x, 100));
ok("segment stays put", D.clipLine({ x: 40, y: 50 }, { x: 60, y: 50 }, rect, "segment")[1].x === 60);
ok("line missing the plot = null",
  D.clipLine({ x: 10, y: -50 }, { x: 20, y: -50 }, rect, "line") === null);
const circ = D.circumcircle({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 });
ok("circumcircle unit circle", near(circ.cx, 0, 1e-9) && near(circ.cy, 0, 1e-9) && near(circ.r, 1));
ok("circumcircle collinear = null",
  D.circumcircle({ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }) === null);
const bez = D.bezierPoint({ x: 0, y: 0 }, { x: 0, y: 10 }, { x: 10, y: 10 }, 0.5);
ok("bezier midpoint", near(bez.x, 2.5) && near(bez.y, 7.5));
const simplified = D.simplifyPath(
  [{ x: 0, y: 0 }, { x: 1, y: 0.1 }, { x: 2, y: 5 }, { x: 3, y: 0.1 }, { x: 4, y: 0 }], 1);
ok("simplifyPath drops near-collinear, keeps spike + ends",
  simplified.length === 3 && simplified[1].y === 5);

/* ---- measure / position ---- */
const m = D.measureStats({ t: 0, p: 100 }, { t: 3600e3, p: 110 }, 900e3);
ok("measure Δ, %, bars", m.dPrice === 10 && near(m.dPct, 10) && near(m.bars, 4));
const lp = D.positionStats("long", 100, 95, 115);
ok("long R:R 3, stop -5%, target +15%",
  lp.valid && near(lp.rr, 3) && near(lp.stopPct, -5) && near(lp.targetPct, 15));
const sp = D.positionStats("short", 100, 105, 85);
ok("short R:R 3", sp.valid && near(sp.rr, 3));
ok("invalid long flagged (stop above entry)",
  !D.positionStats("long", 100, 105, 115).valid);
ok("invalid short flagged (target above entry)",
  !D.positionStats("short", 100, 105, 115).valid);

/* ---- validation / sanitizing persisted drawings ---- */
ok("legacy v4 drawing still valid",
  !!D.validateDrawing({ type: "fib", pts: [{ t: 1, p: 100 }, { t: 2, p: 110 }] }));
ok("unknown type rejected", D.validateDrawing({ type: "nope", pts: [{ t: 1, p: 1 }] }) === null);
ok("too few points rejected",
  D.validateDrawing({ type: "channel", pts: [{ t: 1, p: 1 }, { t: 2, p: 2 }] }) === null);
ok("non-finite / non-positive prices dropped",
  D.validateDrawing({ type: "hline", pts: [{ t: 1, p: NaN }] }) === null &&
  D.validateDrawing({ type: "hline", pts: [{ t: 1, p: -5 }] }) === null);
const cleaned = D.validateDrawing({ type: "text", pts: [{ t: 1, p: 5 }],
  text: "x".repeat(200), color: "red;evil", width: 99 });
ok("text capped, bad colour dropped, width clamped",
  cleaned.text.length === 120 && !cleaned.color && cleaned.width === 4);
const many = { BTCUSDT: Array.from({ length: 250 }, (_, i) =>
  ({ type: "hline", pts: [{ t: i, p: 100 + i }] })), ETHUSDT: "junk", SOLUSDT: [] };
const sanitized = D.sanitizeDrawings(many);
ok("sanitize caps per symbol, drops junk symbols",
  sanitized.BTCUSDT.length === D.MAX_PER_SYMBOL && !sanitized.ETHUSDT && !sanitized.SOLUSDT);
ok("sanitize garbage = {}", JSON.stringify(D.sanitizeDrawings(null)) === "{}" &&
  JSON.stringify(D.sanitizeDrawings("x")) === "{}");

/* ---- undo/redo history ---- */
const h = D.createHistory(3);
h.record("a"); h.record("b"); h.record("c");
ok("undo walks back", h.undo() === "b" && h.undo() === "a" && h.undo() === null);
ok("redo walks forward", h.redo() === "b" && h.canRedo());
h.record("d");
ok("new record truncates redo branch", !h.canRedo() && h.undo() === "b");
const h2 = D.createHistory(2);
h2.record("1"); h2.record("2"); h2.record("3");
ok("history cap drops oldest", h2.undo() === "2" && h2.undo() === null);

/* ---- heatmap archive: compaction, pruning, gaps, round-trip ---- */
const NOW = 1700000000000;
const snap = (t, mid) => ({ t, mid: mid || 100,
  bids: [[99.5, 1.23456789], [99.4, 2], [99.5, 9]], asks: [[100.5, 3], [100.6, 4]] });
const compact = D.compactSnap(snap(NOW), 18);
ok("compact dedupes prices, keeps best levels",
  compact.bids.length === 2 && compact.bids[0][0] === 99.5 && compact.asks[0][0] === 100.5);
ok("compact rejects empty side", D.compactSnap({ t: NOW, bids: [], asks: [[1, 1]] }) === null);
ok("compact derives mid when missing",
  near(D.compactSnap({ t: NOW, bids: [[99, 1]], asks: [[101, 1]] }).mid, 100));
const series = Array.from({ length: 1000 }, (_, i) => snap(NOW - (1000 - i) * 12000));
const pruned = D.pruneHeat(series, NOW);
ok("prune caps snapshot count (newest kept)",
  pruned.length === D.HEAT.maxSnaps && pruned[pruned.length - 1].t === NOW - 12000);
const aged = D.pruneHeat([snap(NOW - 100 * 3600e3), snap(NOW - 1000)], NOW);
ok("prune drops older than max age (72h)", aged.length === 1);
const byteCapped = D.pruneHeat(series.slice(-200), NOW, { maxBytes: 20000 });
ok("prune caps serialized bytes", JSON.stringify(byteCapped).length <= 20000 && byteCapped.length > 1);
const merged = D.mergeHeat([snap(NOW - 24000)], [snap(NOW - 12000), snap(NOW - 24000)], NOW);
ok("merge dedupes by timestamp, sorted",
  merged.length === 2 && merged[0].t < merged[1].t);
const gapped = [snap(NOW - 3600e3), snap(NOW - 3540e3), snap(NOW - 600e3), snap(NOW)];
const gaps = D.heatGaps(gapped);
ok("gaps detected, not invented away", gaps.length === 2 && gaps[0].ms === 2940e3);
ok("no gaps in continuous series", D.heatGaps(series.slice(-10)).length === 0);
const thinned = D.thinHeat(
  Array.from({ length: 601 }, (_, i) => snap(NOW - (600 - i) * 3000)), NOW);
ok("thin keeps recent live cadence, older at archive cadence",
  thinned.length < 601 && thinned[thinned.length - 1].t === NOW &&
  thinned.filter(s => NOW - s.t > 600000).every((s, i, arr) =>
    i === 0 || s.t - arr[i - 1].t >= 12000));
const roundTrip = D.parseHeat(D.serializeHeat("BTCUSDT", gapped, NOW), "BTCUSDT", NOW);
ok("archive serialize/parse round-trip", roundTrip.length === 4 && roundTrip[0].t === NOW - 3600e3);
ok("archive for other symbol rejected",
  D.parseHeat(D.serializeHeat("BTCUSDT", gapped, NOW), "ETHUSDT", NOW).length === 0);
ok("corrupt archive = [] (no throw)",
  D.parseHeat("{broken", "BTCUSDT", NOW).length === 0 &&
  D.parseHeat(null, "BTCUSDT", NOW).length === 0 &&
  D.parseHeat('{"v":2,"symbol":"BTCUSDT","snaps":[]}', "BTCUSDT", NOW).length === 0);
const evict = D.planHeatEviction([
  { key: "fft_heat_v1_BTCUSDT", bytes: 800000, lastT: NOW },
  { key: "fft_heat_v1_ETHUSDT", bytes: 800000, lastT: NOW - 86400e3 },
  { key: "fft_heat_v1_SOLUSDT", bytes: 800000, lastT: NOW - 3600e3 },
  { key: "fft_heat_v1_XRPUSDT", bytes: 800000, lastT: NOW - 7200e3 }
], 3000000, "fft_heat_v1_BTCUSDT");
ok("eviction oldest-first, never the symbol being written",
  JSON.stringify(evict) === JSON.stringify(["fft_heat_v1_ETHUSDT"]));
ok("no eviction under budget",
  D.planHeatEviction([{ key: "k", bytes: 10, lastT: 1 }], 100, "k").length === 0);

/* ---- static wiring checks (tools.js is a browser IIFE) ---- */
const toolsSrc = fs.readFileSync(__dirname + "/../assets/tools.js", "utf8");
const fpRegion = toolsSrc.slice(toolsSrc.indexOf("2. ADVANCED OF CHART"),
  toolsSrc.indexOf("3. VOLUME PROFILE"));
ok("toolbar built from catalog with groups",
  fpRegion.includes("drawbarHtml") && fpRegion.includes("DR.GROUPS.map") &&
  fpRegion.includes("DR.TOOLS.length"));
ok("every catalog tool has a renderer case",
  D.TOOLS.every(t => fpRegion.includes('case "' + t.id + '"') ||
    fpRegion.includes('case "' + t.id + '":') ||
    new RegExp('case "[a-z]+": case "' + t.id + '"').test(fpRegion)));
ok("every catalog tool has a hit-test case",
  D.TOOLS.every(t => fpRegion.split("function hitDrawing")[1].includes('"' + t.id + '"')));
ok("drawings persist per symbol + sanitized on load",
  fpRegion.includes('fpStore.save("fft_drawings_v4"') &&
  toolsSrc.includes("sanitizeDrawings(fpStore.load"));
ok("selection/move/anchor-drag/undo/delete wired",
  fpRegion.includes('kind: "move"') && fpRegion.includes('kind: "anchor"') &&
  fpRegion.includes("history.undo()") && fpRegion.includes("deleteSelected"));
ok("touch drawing does not scroll the page",
  fpRegion.includes('cv.style.touchAction = id === "cursor" ? "auto" : "none"'));
ok("heatmap archive persisted + loaded per symbol",
  fpRegion.includes('"fft_heat_v1_" + symbol') && fpRegion.includes("DR.parseHeat") &&
  fpRegion.includes("loadHeat(S.symbol)"));
ok("heatmap gaps labeled honestly, time-spaced columns",
  fpRegion.includes("never interpolated") && fpRegion.includes("DR.heatGaps") &&
  fpRegion.includes("recorded on this device since"));
ok("symbol switch resets heat + selection (no cross-symbol bleed)",
  fpRegion.includes("resetForSymbol()") && fpRegion.includes("symbol !== S.symbol"));
ok("36-tool claim matches catalog",
  toolsSrc.includes('"36", "Drawing tools"') && D.TOOLS.length === 36);
const indexSrc = fs.readFileSync(__dirname + "/../index.html", "utf8");
ok("drawings.js loaded before tools.js",
  indexSrc.indexOf("assets/drawings.js") > -1 &&
  indexSrc.indexOf("assets/drawings.js") < indexSrc.indexOf("assets/tools.js"));


/* ---- v4.5 audit blockers (static: tools.js is a browser IIFE) ---- */
ok("fin() null-safe check defined, no bare isFinite( left in tools.js",
  toolsSrc.includes("const fin = v =>") &&
  (toolsSrc.match(/[^.\w]isFinite\(/g) || []).length === 0);
ok("normK takerBuy null stays null (not 0)",
  toolsSrc.includes("takerBuy: fin(k.takerBuy) ? +k.takerBuy : null"));
ok("sector aggregation filters nulls via fin (median + cap-weighted)",
  toolsSrc.includes("members.map(m => m[key]).filter(fin)") &&
  toolsSrc.includes("items.filter(x => fin(x[key]))"));
ok("confluence checks tri-state; unavailable never bearish",
  toolsSrc.includes("const tri = checks.map") &&
  toolsSrc.includes("available += subAvail") &&
  toolsSrc.includes("never counted bearish"));
ok("coin-report votes tri-state with n/a chips",
  toolsSrc.includes("naVotes") && toolsSrc.includes("unavailable, not counted"));
ok("empty-klines guards on last-candle reads",
  !toolsSrc.includes("k[k.length - 1].close)") &&
  toolsSrc.includes("k.length ? k[k.length - 1].close : null"));
ok("VP bar cap no longer truncates 15d/2M/3M previous periods",
  toolsSrc.includes("Math.min(6000, Math.ceil((end - prevStart)") &&
  toolsSrc.includes("previous period is truncated"));
ok("sector defaults: 24H sort, ecosystems hidden with toggle",
  toolsSrc.includes('sort: { key: "h24", dir: -1 }') &&
  toolsSrc.includes("showEco: false") && toolsSrc.includes('"sec-eco"'));
ok("stale sector snapshot banner, never labeled live",
  toolsSrc.includes("Showing the cached snapshot from") &&
  toolsSrc.includes("never labeled live"));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
