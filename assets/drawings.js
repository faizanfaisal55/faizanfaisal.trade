/*
 * Faizan Faisal Trades — Advanced OF Chart drawing tools + liquidity
 * heatmap archive (pure logic; rendering/interaction live in tools.js).
 *
 * Every catalogued tool draws real geometry from the user's own anchor
 * points ({t: epoch ms, p: price}); nothing here invents market data.
 * The heatmap archive only stores depth snapshots this device actually
 * recorded — gaps stay gaps (see heatGaps), they are never interpolated.
 *
 * Browser: window.FFT_DRAW. Node: module.exports (tests import this file).
 */
(function () {
  "use strict";

  /* ---------------- tool catalog ----------------
     pts: anchor points the user places (1, 2, 3), "multi" = click per
     vertex, double-click / Enter to finish, "free" = drag freehand.
     Cursor / Erase / Alert are utilities in the toolbar, not counted
     as drawing tools. */
  var GROUPS = ["Lines", "Shapes & channels", "Fib & Gann", "Measure & position", "Annotate"];
  var TOOLS = [
    /* Lines (8) */
    { id: "trendline", label: "Trendline", group: "Lines", pts: 2, hint: "Drag, or click two points" },
    { id: "ray", label: "Ray", group: "Lines", pts: 2, hint: "Extends past the second point" },
    { id: "extended", label: "Extended line", group: "Lines", pts: 2, hint: "Extends both ways across the chart" },
    { id: "hline", label: "Horizontal line", group: "Lines", pts: 1, hint: "Click a price level" },
    { id: "hray", label: "Horizontal ray", group: "Lines", pts: 1, hint: "Click where the ray starts" },
    { id: "vline", label: "Vertical line", group: "Lines", pts: 1, hint: "Click a time" },
    { id: "cross", label: "Cross line", group: "Lines", pts: 1, hint: "Click — full horizontal + vertical" },
    { id: "infoline", label: "Info line", group: "Lines", pts: 2, hint: "Line with Δprice, % and bars" },
    /* Shapes & channels (11) */
    { id: "channel", label: "Parallel channel", group: "Shapes & channels", pts: 3, hint: "Two points for one edge, third for the parallel edge" },
    { id: "regression", label: "Regression channel", group: "Shapes & channels", pts: 2, hint: "Drag across candles — least-squares fit ±1σ/±2σ on closes" },
    { id: "pitchfork", label: "Pitchfork", group: "Shapes & channels", pts: 3, hint: "Pivot, then the two swing points (Andrews)" },
    { id: "rect", label: "Rectangle", group: "Shapes & channels", pts: 2, hint: "Drag a zone" },
    { id: "ellipse", label: "Ellipse", group: "Shapes & channels", pts: 2, hint: "Drag the bounding box" },
    { id: "triangle", label: "Triangle", group: "Shapes & channels", pts: 3, hint: "Click three corners" },
    { id: "arc", label: "Arc", group: "Shapes & channels", pts: 3, hint: "Click three points on the arc" },
    { id: "curve", label: "Curve", group: "Shapes & channels", pts: 3, hint: "Start, control point, end (quadratic Bézier)" },
    { id: "path", label: "Path / polyline", group: "Shapes & channels", pts: "multi", hint: "Click each vertex — double-click or Enter to finish" },
    { id: "brush", label: "Brush", group: "Shapes & channels", pts: "free", hint: "Drag to draw freehand" },
    { id: "highlighter", label: "Highlighter", group: "Shapes & channels", pts: "free", hint: "Drag — thick translucent stroke" },
    /* Fib & Gann (7) */
    { id: "fib", label: "Fib retracement", group: "Fib & Gann", pts: 2, hint: "Swing start → swing end" },
    { id: "fibext", label: "Fib extension", group: "Fib & Gann", pts: 3, hint: "Impulse start, impulse end, retracement end" },
    { id: "fibtime", label: "Fib time zones", group: "Fib & Gann", pts: 2, hint: "Two points set the unit interval" },
    { id: "fibfan", label: "Fib fan", group: "Fib & Gann", pts: 2, hint: "Anchor → swing end; fan through retracement levels" },
    { id: "fibarcs", label: "Fib arcs", group: "Fib & Gann", pts: 2, hint: "Centre → radius point; arcs at fib ratios" },
    { id: "gannfan", label: "Gann fan", group: "Fib & Gann", pts: 2, hint: "Drag vector = 1×1; fan at 1×2…8×1 ratios of it" },
    { id: "gannbox", label: "Gann box", group: "Fib & Gann", pts: 2, hint: "Drag a box — divided in eighths with diagonals" },
    /* Measure & position (5) */
    { id: "measure", label: "Measure / ruler", group: "Measure & position", pts: 2, hint: "Drag — Δprice, %, bars and time" },
    { id: "daterange", label: "Date range", group: "Measure & position", pts: 2, hint: "Drag a time band — bars + duration" },
    { id: "pricerange", label: "Price range", group: "Measure & position", pts: 2, hint: "Drag a price band — Δ and %" },
    { id: "longpos", label: "Long position", group: "Measure & position", pts: 3, hint: "Click entry, then stop, then target" },
    { id: "shortpos", label: "Short position", group: "Measure & position", pts: 3, hint: "Click entry, then stop, then target" },
    /* Annotate (5) */
    { id: "text", label: "Text label", group: "Annotate", pts: 1, hint: "Click, type, Enter" },
    { id: "callout", label: "Callout", group: "Annotate", pts: 2, hint: "Anchor point → label position, then type" },
    { id: "pricelabel", label: "Price label", group: "Annotate", pts: 1, hint: "Click — pins the exact price" },
    { id: "arrow", label: "Arrow", group: "Annotate", pts: 2, hint: "Drag from tail to head" },
    { id: "marker", label: "Marker", group: "Annotate", pts: 1, hint: "Click — pin with time + price" }
  ];
  var TOOL_BY_ID = {};
  TOOLS.forEach(function (t) { TOOL_BY_ID[t.id] = t; });
  var COLORS = ["#f5b544", "#22d3ee", "#16c784", "#a855f7", "#ea3943", "#e2e8f0"];

  /* ---------------- fib / gann maths ---------------- */
  var FIB_RETRACE = [0, 0.236, 0.382, 0.5, 0.618, 0.65, 0.786, 1];
  var FIB_EXTEND = [0, 0.382, 0.618, 1, 1.272, 1.414, 1.618, 2, 2.618];
  var FIB_TIME = [0, 1, 2, 3, 5, 8, 13, 21, 34];
  var GANN_RATIOS = [[1, 8], [1, 4], [1, 3], [1, 2], [1, 1], [2, 1], [3, 1], [4, 1], [8, 1]];

  /* Retracement: a = swing start, b = swing end. Level r sits r of the
     way back from b toward a (works for up and down swings). */
  function fibRetracement(a, b) {
    return FIB_RETRACE.map(function (r) { return { r: r, p: b.p - (b.p - a.p) * r }; });
  }
  /* Extension: impulse a→b, retracement ends at c; targets project the
     impulse length from c. */
  function fibExtension(a, b, c) {
    return FIB_EXTEND.map(function (r) { return { r: r, p: c.p + (b.p - a.p) * r }; });
  }
  function fibTimeZones(a, b) {
    var dt = b.t - a.t;
    return FIB_TIME.map(function (n) { return { n: n, t: a.t + n * dt }; });
  }
  /* Fan rays from a through the retracement prices at b's time. */
  function fibFan(a, b) {
    return [0.382, 0.5, 0.618].map(function (r) {
      return { r: r, through: { t: b.t, p: b.p - (b.p - a.p) * r } };
    });
  }

  /* ---------------- channel / pitchfork geometry (data coords) ------
     Parallelism is affine-invariant, so offsets computed in (t,p)
     space stay parallel on screen at any zoom/resize. */
  function channelLines(a, b, c) {
    var dt = b.t - a.t, dp = b.p - a.p;
    return {
      edge1: [a, b],
      edge2: [c, { t: c.t + dt, p: c.p + dp }],
      mid: [{ t: (a.t + c.t) / 2, p: (a.p + c.p) / 2 },
            { t: (a.t + c.t) / 2 + dt, p: (a.p + c.p) / 2 + dp }]
    };
  }
  function pitchforkLines(a, b, c) {
    var m = { t: (b.t + c.t) / 2, p: (b.p + c.p) / 2 };
    var dt = m.t - a.t, dp = m.p - a.p;
    return {
      median: [a, { t: m.t + dt, p: m.p + dp }],
      tineB: [b, { t: b.t + 2 * dt, p: b.p + 2 * dp }],
      tineC: [c, { t: c.t + 2 * dt, p: c.p + 2 * dp }],
      base: [b, c]
    };
  }

  /* Least-squares regression on candle closes inside [t0,t1].
     Returns null with fewer than 3 closes — never a fake fit. */
  function regressionChannel(candles, t0, t1) {
    var lo = Math.min(t0, t1), hi = Math.max(t0, t1);
    var pts = (candles || []).filter(function (c) {
      return c && isFinite(c.time) && isFinite(c.close) && c.time >= lo && c.time <= hi;
    });
    if (pts.length < 3) return null;
    var n = pts.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    /* centre x on the first point for numerical stability */
    var x0 = pts[0].time;
    pts.forEach(function (c) {
      var x = c.time - x0, y = c.close;
      sx += x; sy += y; sxx += x * x; sxy += x * y;
    });
    var denom = n * sxx - sx * sx;
    if (!denom) return null;
    var slope = (n * sxy - sx * sy) / denom;         /* price per ms */
    var intercept = (sy - slope * sx) / n;           /* price at x0 */
    var ss = 0;
    pts.forEach(function (c) {
      var r = c.close - (intercept + slope * (c.time - x0));
      ss += r * r;
    });
    var sigma = Math.sqrt(ss / n);
    return { n: n, x0: x0, slope: slope, intercept: intercept, sigma: sigma,
             from: pts[0].time, to: pts[n - 1].time,
             at: function (t) { return intercept + slope * (t - x0); } };
  }

  /* ---------------- generic geometry ---------------- */
  function distToSegment(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var u = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    u = Math.max(0, Math.min(1, u));
    var qx = x1 + u * dx, qy = y1 + u * dy;
    return Math.hypot(px - qx, py - qy);
  }
  /* Clip the infinite line / ray through a,b (pixel coords) to a rect.
     mode: "segment" | "ray" (from a through b) | "line".
     Returns [p1,p2] or null when nothing is inside. */
  function clipLine(a, b, rect, mode) {
    var dx = b.x - a.x, dy = b.y - a.y;
    if (!dx && !dy) return null;
    var t0 = mode === "line" ? -Infinity : 0;
    var t1 = mode === "segment" ? 1 : Infinity;
    var sides = [[-dx, a.x - rect.x], [dx, rect.x + rect.w - a.x],
                 [-dy, a.y - rect.y], [dy, rect.y + rect.h - a.y]];
    for (var i = 0; i < sides.length; i++) {
      var p = sides[i][0], q = sides[i][1];
      if (p === 0) { if (q < 0) return null; continue; }
      var r = q / p;
      if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
      else { if (r < t0) return null; if (r < t1) t1 = r; }
    }
    if (!isFinite(t0) || !isFinite(t1) || t1 < t0) return null;
    return [{ x: a.x + dx * t0, y: a.y + dy * t0 },
            { x: a.x + dx * t1, y: a.y + dy * t1 }];
  }
  /* Circle through 3 pixel points; null when (near-)collinear. */
  function circumcircle(a, b, c) {
    var d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    if (Math.abs(d) < 1e-9) return null;
    var a2 = a.x * a.x + a.y * a.y, b2 = b.x * b.x + b.y * b.y, c2 = c.x * c.x + c.y * c.y;
    var cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
    var cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
    return { cx: cx, cy: cy, r: Math.hypot(a.x - cx, a.y - cy) };
  }
  function bezierPoint(a, ctrl, b, t) {
    var u = 1 - t;
    return { x: u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x,
             y: u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y };
  }
  /* Douglas–Peucker simplification for freehand strokes (pixel pts). */
  function simplifyPath(pts, eps) {
    if (!pts || pts.length < 3) return (pts || []).slice();
    var keep = new Array(pts.length).fill(false);
    keep[0] = keep[pts.length - 1] = true;
    var stack = [[0, pts.length - 1]];
    while (stack.length) {
      var seg = stack.pop(), i0 = seg[0], i1 = seg[1], worst = -1, worstD = eps;
      for (var i = i0 + 1; i < i1; i++) {
        var d = distToSegment(pts[i].x, pts[i].y, pts[i0].x, pts[i0].y, pts[i1].x, pts[i1].y);
        if (d > worstD) { worstD = d; worst = i; }
      }
      if (worst >= 0) { keep[worst] = true; stack.push([i0, worst], [worst, i1]); }
    }
    return pts.filter(function (_, i) { return keep[i]; });
  }

  /* ---------------- measure / position stats ---------------- */
  function measureStats(a, b, tfMs) {
    var dp = b.p - a.p;
    return { dPrice: dp, dPct: a.p ? dp / a.p * 100 : null,
             bars: tfMs ? (b.t - a.t) / tfMs : null, durationMs: b.t - a.t };
  }
  function positionStats(side, entry, stop, target) {
    var risk = Math.abs(entry - stop), reward = Math.abs(target - entry);
    var valid = side === "long" ? (stop < entry && target > entry)
                                : (stop > entry && target < entry);
    return { valid: valid, risk: risk, reward: reward,
             rr: risk > 0 ? reward / risk : null,
             stopPct: entry ? (stop - entry) / entry * 100 : null,
             targetPct: entry ? (target - entry) / entry * 100 : null };
  }

  /* ---------------- drawing state: validation + history ---------------- */
  var MAX_PER_SYMBOL = 200, MAX_PTS = 500;
  function validateDrawing(d) {
    if (!d || !TOOL_BY_ID[d.type] || !Array.isArray(d.pts)) return null;
    var tool = TOOL_BY_ID[d.type];
    var pts = d.pts.filter(function (q) {
      return q && isFinite(q.t) && isFinite(q.p) && q.p > 0;
    }).slice(0, MAX_PTS).map(function (q) { return { t: +q.t, p: +q.p }; });
    var need = typeof tool.pts === "number" ? tool.pts : 2;
    if (pts.length < need) return null;
    if (typeof tool.pts === "number") pts = pts.slice(0, tool.pts);
    var out = { type: d.type, pts: pts };
    if (typeof d.text === "string" && d.text) out.text = d.text.slice(0, 120);
    if (typeof d.color === "string" && /^#[0-9a-fA-F]{6}$/.test(d.color)) out.color = d.color;
    if (isFinite(d.width)) out.width = Math.max(1, Math.min(4, +d.width));
    if (typeof d.id === "string" && d.id) out.id = d.id.slice(0, 40);
    return out;
  }
  function sanitizeDrawings(all) {
    var out = {};
    if (!all || typeof all !== "object") return out;
    Object.keys(all).forEach(function (sym) {
      if (!Array.isArray(all[sym])) return;
      var list = all[sym].map(validateDrawing).filter(Boolean).slice(-MAX_PER_SYMBOL);
      if (list.length) out[sym] = list;
    });
    return out;
  }
  /* Snapshot undo/redo. record(state) after each change (and once with
     the initial state); undo()/redo() return the state to restore. */
  function createHistory(limit) {
    var stack = [], idx = -1, cap = limit || 60;
    return {
      record: function (state) {
        stack = stack.slice(0, idx + 1);
        stack.push(state);
        if (stack.length > cap) stack.shift();
        idx = stack.length - 1;
      },
      undo: function () { return idx > 0 ? stack[--idx] : null; },
      redo: function () { return idx < stack.length - 1 ? stack[++idx] : null; },
      canUndo: function () { return idx > 0; },
      canRedo: function () { return idx < stack.length - 1; }
    };
  }

  /* ---------------- heatmap archive ----------------
     Recorded on this device only. Live recording ticks every ~3s; the
     archive keeps one snapshot per ARCHIVE_EVERY_MS so a reload still
     shows hours of real recorded depth, bounded in count, age and
     bytes. Gaps (tool closed, symbol switched) are reported, and the
     renderer spaces columns by real time so gaps show as blank. */
  var HEAT = { maxSnaps: 750, maxAgeMs: 72 * 3600e3, levels: 18,
               archiveEveryMs: 12000, maxBytesPerSymbol: 900000,
               totalBudgetBytes: 3000000, gapThresholdMs: 60000 };
  function roundSig(v, sig) {
    if (!isFinite(v) || v === 0) return v;
    var pow = Math.pow(10, sig - 1 - Math.floor(Math.log10(Math.abs(v))));
    return Math.round(v * pow) / pow;
  }
  function compactLevels(levels, n, desc) {
    var seen = {}, out = [];
    (levels || []).forEach(function (l) {
      if (!Array.isArray(l)) return;
      var p = +l[0], q = +l[1];
      if (!(p > 0) || !(q > 0) || !isFinite(p) || !isFinite(q)) return;
      var key = String(roundSig(p, 8));
      if (seen[key]) return;
      seen[key] = 1;
      out.push([roundSig(p, 8), roundSig(q, 6)]);
    });
    out.sort(function (a, b) { return desc ? b[0] - a[0] : a[0] - b[0]; });
    return out.slice(0, n);
  }
  function compactSnap(snap, levels) {
    if (!snap || !isFinite(snap.t)) return null;
    var bids = compactLevels(snap.bids, levels || HEAT.levels, true);
    var asks = compactLevels(snap.asks, levels || HEAT.levels, false);
    if (!bids.length || !asks.length) return null;
    var mid = isFinite(snap.mid) && snap.mid > 0 ? snap.mid
      : (bids[0][0] + asks[0][0]) / 2;
    return { t: Math.round(snap.t), mid: roundSig(mid, 8), bids: bids, asks: asks };
  }
  function pruneHeat(snaps, now, opts) {
    opts = opts || {};
    var maxSnaps = opts.maxSnaps || HEAT.maxSnaps;
    var maxAge = opts.maxAgeMs || HEAT.maxAgeMs;
    var maxBytes = opts.maxBytes || HEAT.maxBytesPerSymbol;
    var byT = {};
    (snaps || []).forEach(function (s) {
      var c = compactSnap(s, opts.levels);
      if (c && c.t <= now + 60000 && now - c.t <= maxAge) byT[c.t] = c;
    });
    var out = Object.keys(byT).map(function (k) { return byT[k]; })
      .sort(function (a, b) { return a.t - b.t; });
    if (out.length > maxSnaps) out = out.slice(out.length - maxSnaps);
    while (out.length > 1 && JSON.stringify(out).length > maxBytes) {
      out = out.slice(Math.max(1, Math.floor(out.length * 0.1)));
    }
    return out;
  }
  function mergeHeat(existing, incoming, now, opts) {
    return pruneHeat([].concat(existing || [], incoming || []), now, opts);
  }
  /* Thin a combined live+archive series for display/storage: recent
     snapshots keep live cadence, older ones are kept at archive
     cadence so hours of history are not pushed out by 3s ticks. */
  function thinHeat(snaps, now, recentMs, spacingMs) {
    var sorted = (snaps || []).slice().sort(function (a, b) { return a.t - b.t; });
    var out = [], lastKeptOlder = -Infinity;
    sorted.forEach(function (s) {
      if (now - s.t <= (recentMs || 600000)) { out.push(s); return; }
      if (s.t - lastKeptOlder >= (spacingMs || HEAT.archiveEveryMs)) {
        out.push(s); lastKeptOlder = s.t;
      }
    });
    return out;
  }
  function heatGaps(snaps, thresholdMs) {
    var th = thresholdMs || HEAT.gapThresholdMs, gaps = [];
    var sorted = (snaps || []).slice().sort(function (a, b) { return a.t - b.t; });
    for (var i = 1; i < sorted.length; i++) {
      var ms = sorted[i].t - sorted[i - 1].t;
      if (ms > th) gaps.push({ from: sorted[i - 1].t, to: sorted[i].t, ms: ms });
    }
    return gaps;
  }
  function serializeHeat(symbol, snaps, now) {
    return JSON.stringify({ v: 1, symbol: symbol, savedAt: now,
                            snaps: pruneHeat(snaps, now) });
  }
  function parseHeat(str, symbol, now) {
    try {
      var data = JSON.parse(str || "null");
      if (!data || data.v !== 1 || data.symbol !== symbol ||
          !Array.isArray(data.snaps)) return [];
      return pruneHeat(data.snaps, now || Date.now());
    } catch (e) { return []; }
  }
  /* Which stored archives to evict (oldest last-recorded first, never
     the symbol being written) to fit the total localStorage budget. */
  function planHeatEviction(entries, budget, keepKey) {
    var total = entries.reduce(function (a, e) { return a + e.bytes; }, 0);
    if (total <= budget) return [];
    var evict = [];
    entries.filter(function (e) { return e.key !== keepKey; })
      .sort(function (a, b) { return a.lastT - b.lastT; })
      .forEach(function (e) {
        if (total > budget) { evict.push(e.key); total -= e.bytes; }
      });
    return evict;
  }

  var FFT_DRAW = {
    GROUPS: GROUPS, TOOLS: TOOLS, TOOL_BY_ID: TOOL_BY_ID, COLORS: COLORS,
    FIB_RETRACE: FIB_RETRACE, FIB_EXTEND: FIB_EXTEND, FIB_TIME: FIB_TIME,
    GANN_RATIOS: GANN_RATIOS,
    fibRetracement: fibRetracement, fibExtension: fibExtension,
    fibTimeZones: fibTimeZones, fibFan: fibFan,
    channelLines: channelLines, pitchforkLines: pitchforkLines,
    regressionChannel: regressionChannel,
    distToSegment: distToSegment, clipLine: clipLine,
    circumcircle: circumcircle, bezierPoint: bezierPoint,
    simplifyPath: simplifyPath,
    measureStats: measureStats, positionStats: positionStats,
    validateDrawing: validateDrawing, sanitizeDrawings: sanitizeDrawings,
    createHistory: createHistory, MAX_PER_SYMBOL: MAX_PER_SYMBOL,
    HEAT: HEAT, compactSnap: compactSnap, pruneHeat: pruneHeat,
    mergeHeat: mergeHeat, thinHeat: thinHeat, heatGaps: heatGaps,
    serializeHeat: serializeHeat, parseHeat: parseHeat,
    planHeatEviction: planHeatEviction
  };
  if (typeof window !== "undefined") window.FFT_DRAW = FFT_DRAW;
  if (typeof globalThis !== "undefined") globalThis.FFT_DRAW = FFT_DRAW;
  if (typeof module !== "undefined" && module.exports) module.exports = FFT_DRAW;
})();
