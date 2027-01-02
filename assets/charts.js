/* FFT chart engine v4 — one correct, HiDPI, axis-aware chart component
   reused by every tool. Pure math is UMD-exported for Node tests; the
   canvas renderers attach to window.FFT_CHARTS in the browser.

   v4 fixes vs v3 QA: axis gutters are MEASURED from the actual tick labels
   (no clipped prices), level labels are de-collided with leader ticks,
   the last-price tag lives in the axis gutter (TradingView style) instead
   of overlapping plot labels, the volume-profile panel sits between plot
   and gutter (never over axis labels), x labels are clamped inside the
   canvas, the "Vol" tag is inside the volume subplot, far-away levels no
   longer stretch the domain (edge tags instead), legends wrap, and the
   crosshair carries price/time axis tags. Colors read the CSS tokens
   (--green/--red/--sell-purple/--accent/…) with hex fallbacks. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.FFT_CHARTS = api;
})(typeof self !== "undefined" ? self : null, function () {
  "use strict";

  /* ---------------- pure math (unit-tested) ---------------- */

  /* "Nice" axis ticks: step is always 1/2/5 × 10^n, ticks cover [min,max]. */
  function tickStep(range, target) {
    if (!(range > 0) || !isFinite(range)) return 1;
    const raw = range / Math.max(1, target || 5);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    return (norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10) * mag;
  }
  function niceTicks(min, max, target) {
    if (!isFinite(min) || !isFinite(max)) return [0, 1];
    if (min === max) { const p = Math.abs(min) * 0.01 || 1; min -= p; max += p; }
    if (min > max) { const t = min; min = max; max = t; }
    const step = tickStep(max - min, target || 5);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const out = [];
    for (let v = lo; v <= hi + step * 1e-9; v += step) out.push(+v.toFixed(12));
    return out;
  }
  /* Row height for footprint / profile binning: a 1/2/5 step that yields
     roughly `targetRows` rows across the range. */
  function niceRowStep(range, targetRows) {
    return tickStep(Math.abs(range) || 1, Math.max(4, targetRows || 24));
  }
  /* Padded domain that always contains the data and (optionally) zero/hlines. */
  function domain(values, opts) {
    opts = opts || {};
    const vals = values.filter(v => isFinite(v));
    let min = vals.length ? Math.min.apply(null, vals) : 0;
    let max = vals.length ? Math.max.apply(null, vals) : 1;
    (opts.include || []).forEach(v => { if (isFinite(v)) { min = Math.min(min, v); max = Math.max(max, v); } });
    if (opts.zero) { min = Math.min(min, 0); max = Math.max(max, 0); }
    if (opts.min !== undefined) min = opts.min;
    if (opts.max !== undefined) max = opts.max;
    if (min === max) { const p = Math.abs(min) * 0.02 || 1; min -= p; max += p; }
    const pad = (max - min) * (opts.pad === undefined ? 0.07 : opts.pad);
    if (opts.min === undefined) min -= pad;
    if (opts.max === undefined) max += pad;
    return [min, max];
  }
  /* Domain for candles + levels: levels within `reach` (fraction of the
     candle range) beyond the candles stretch the domain; farther levels
     are reported as off-chart so the caller can draw edge tags instead of
     leaving a third of the chart empty. */
  function candleDomain(klines, levels, reach) {
    const vals = [];
    klines.forEach(c => { vals.push(c.high, c.low); });
    const clean = vals.filter(isFinite);
    if (!clean.length) return { min: 0, max: 1, offChart: [] };
    let lo = Math.min.apply(null, clean), hi = Math.max.apply(null, clean);
    if (hi === lo) { const p = Math.abs(hi) * 0.01 || 1; hi += p; lo -= p; }
    const span = hi - lo, lim = span * (reach === undefined ? 0.45 : reach);
    const offChart = [];
    (levels || []).forEach(v => {
      if (!isFinite(v)) return;
      if (v > hi + lim || v < lo - lim) offChart.push(v);
      else { hi = Math.max(hi, v); lo = Math.min(lo, v); }
    });
    const pad = (hi - lo) * 0.055;
    return { min: lo - pad, max: hi + pad, offChart };
  }
  function linearScale(d0, d1, r0, r1) {
    const span = (d1 - d0) || 1;
    return v => r0 + (v - d0) / span * (r1 - r0);
  }
  /* Price formatting that keeps small-cap coins readable (no "0" labels). */
  function fmtPrice(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    const a = Math.abs(n);
    const dec = a >= 10000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : a >= 0.01 ? 4 : a >= 0.0001 ? 6 : 8;
    return (+n).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function fmtCompact(n) {
    if (!isFinite(n)) return "—";
    const a = Math.abs(n), s = n < 0 ? "-" : "";
    if (a >= 1e12) return s + (a / 1e12).toFixed(2) + "T";
    if (a >= 1e9) return s + (a / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return s + (a / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return s + (a / 1e3).toFixed(1) + "k";
    return s + (Math.round(a * 100) / 100).toString();
  }
  function fmtTime(ts, spanMs) {
    const d = new Date(ts);
    if (spanMs > 370 * 864e5) return d.toLocaleDateString([], { month: "short", year: "2-digit" });
    if (spanMs > 3 * 864e5) return d.toLocaleDateString([], { month: "short", day: "numeric" });
    if (spanMs > 20 * 36e5) return d.toLocaleDateString([], { month: "short", day: "numeric" }) + " " +
      d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  /* Evenly spaced time-axis tick indices (first/last always included). */
  function timeTickIndices(n, target) {
    if (n <= 0) return [];
    if (n === 1) return [0];
    const count = Math.min(n, Math.max(2, target || 5)), out = [];
    for (let i = 0; i < count; i++) out.push(Math.round(i * (n - 1) / (count - 1)));
    return Array.from(new Set(out));
  }
  /* Right-align a series to the visible candle window. Indicators are
     computed on longer history than the window, so the END must line up
     with the last candle — slicing both from the left misaligns them. */
  function alignToWindow(data, windowLen) {
    if (!data || !data.length) return [];
    return data.length >= windowLen ? data.slice(data.length - windowLen)
      : new Array(windowLen - data.length).fill(null).concat(data);
  }
  /* Candle geometry: x center, body box, wick ends — all inside the plot. */
  function candleLayout(klines, plot, y) {
    const n = klines.length, slot = plot.w / Math.max(1, n);
    const bodyW = Math.max(1, Math.min(16, slot * 0.68));
    return klines.map((c, i) => {
      const cx = plot.x + slot * (i + 0.5);
      const top = y(Math.max(c.open, c.close)), bot = y(Math.min(c.open, c.close));
      return { cx, x: cx - bodyW / 2, w: bodyW, top, height: Math.max(1, bot - top),
        wickTop: y(c.high), wickBot: y(c.low), up: c.close >= c.open };
    });
  }
  /* Cumulative resting size from the mid outward (depth-chart curve). */
  function cumulativeDepth(levels) {
    let acc = 0;
    return levels.map(([p, q]) => { acc += q; return { price: p, qty: q, cum: acc }; });
  }
  /* Profile bars mapped onto the SAME price scale as the candles.
     Supports buy/sell split bins ({buyVolume, sellVolume}). */
  function profileLayout(bins, plot, y, maxBarW) {
    const maxV = Math.max.apply(null, bins.map(b => b.volume).concat([0])) || 1;
    return bins.map(b => ({
      yTop: y(b.high), height: Math.max(1, y(b.low) - y(b.high)),
      w: b.volume / maxV * maxBarW,
      buyW: (b.buyVolume || 0) / maxV * maxBarW,
      sellW: (b.sellVolume || 0) / maxV * maxBarW,
      price: b.price, volume: b.volume
    }));
  }
  function nearestIndex(x, plot, n) {
    if (n <= 0) return -1;
    const i = Math.floor((x - plot.x) / (plot.w / n));
    return Math.max(0, Math.min(n - 1, i));
  }
  /* De-collide label centers: input [{y, h}] (desired center + height),
     returns adjusted centers (same order) that keep >= minGap between
     boxes, stay inside [top, bottom] when possible, and move as little
     as possible. Order is preserved (labels never swap). */
  function deCollideLabels(items, minGap, top, bottom) {
    const gap = minGap === undefined ? 2 : minGap;
    const idx = items.map((it, i) => i).sort((a, b) => items[a].y - items[b].y);
    const out = new Array(items.length);
    let cursor = top === undefined ? -Infinity : top;
    idx.forEach(i => {
      const h = items[i].h || 16;
      let cy = Math.max(items[i].y, cursor + h / 2);
      out[i] = cy;
      cursor = cy + h / 2 + gap;
    });
    if (bottom !== undefined && idx.length) {
      const last = idx[idx.length - 1];
      const overflow = out[last] + (items[last].h || 16) / 2 - bottom;
      if (overflow > 0) {
        /* shift the whole stack up, then re-run forward pass from top */
        idx.forEach(i => { out[i] -= overflow; });
        let cur = top === undefined ? -Infinity : top;
        idx.forEach(i => {
          const h = items[i].h || 16;
          out[i] = Math.max(out[i], cur + h / 2);
          cur = out[i] + h / 2 + gap;
        });
      }
    }
    return out;
  }
  /* Width needed for an axis gutter: widest label + padding, clamped. */
  function axisGutter(labels, measure, minW, maxW) {
    let w = 0;
    (labels || []).forEach(l => { w = Math.max(w, measure(String(l))); });
    return Math.max(minW || 44, Math.min(maxW || 110, Math.ceil(w) + 14));
  }
  /* Clamp a centered label's x so its box stays inside [left, right]. */
  function clampLabelX(x, textW, left, right) {
    const half = textW / 2;
    if (right - left <= textW) return (left + right) / 2;
    return Math.max(left + half, Math.min(right - half, x));
  }
  /* Footprint diagonal imbalances. grid[candle][row] = {buy, sell},
     rows ascending by price. Buy imbalance at row r: aggressive buying
     there is >= ratio × aggressive selling one row BELOW (diagonal).
     Sell imbalance at row r: selling >= ratio × buying one row ABOVE.
     A stack is >= 3 consecutive imbalance rows in one candle. */
  function imbalanceRuns(grid, ratio) {
    const r = ratio || 3, buyImb = new Set(), sellImb = new Set(), stacks = [];
    (grid || []).forEach((col, c) => {
      const buyRows = [], sellRows = [];
      col.forEach((cell, row) => {
        const below = col[row - 1], above = col[row + 1];
        if (cell.buy > 0 && below && cell.buy >= r * Math.max(below.sell, 0) && below.sell > 0) {
          buyImb.add(c + ":" + row); buyRows.push(row);
        } else if (cell.buy > 0 && (!below || below.sell === 0) && cell.buy > 0 && row > 0 && col[row - 1] && col[row - 1].buy + col[row - 1].sell > 0) {
          /* zero opposing volume with traded neighbours still counts */
          buyImb.add(c + ":" + row); buyRows.push(row);
        }
        if (cell.sell > 0 && above && above.buy > 0 && cell.sell >= r * above.buy) {
          sellImb.add(c + ":" + row); sellRows.push(row);
        } else if (cell.sell > 0 && above && above.buy === 0 && above.buy + above.sell > 0) {
          sellImb.add(c + ":" + row); sellRows.push(row);
        }
      });
      const runs = (rows, side) => {
        let start = null, prev = null;
        const flush = () => { if (start !== null && prev - start + 1 >= 3) stacks.push({ candle: c, side, from: start, to: prev }); };
        rows.forEach(row => {
          if (start === null) { start = prev = row; }
          else if (row === prev + 1) prev = row;
          else { flush(); start = prev = row; }
        });
        flush();
      };
      runs(buyRows, "buy"); runs(sellRows, "sell");
    });
    return { buyImb, sellImb, stacks };
  }
  /* Legend layout: wrap items into rows that fit maxW (measure = text width). */
  function legendRows(items, measure, maxW) {
    const rows = [[]]; let x = 0;
    (items || []).filter(it => it.label).forEach(it => {
      const w = 19 + measure(it.label) + 16;
      if (x > 0 && x + w > maxW && rows.length < 3) { rows.push([]); x = 0; }
      rows[rows.length - 1].push({ ...it, x, w });
      x += w;
    });
    return rows.filter(r => r.length);
  }

  const pure = { tickStep, niceTicks, niceRowStep, domain, candleDomain, linearScale,
    fmtPrice, fmtCompact, fmtTime, timeTickIndices, alignToWindow, candleLayout,
    cumulativeDepth, profileLayout, nearestIndex, deCollideLabels, axisGutter,
    clampLabelX, imbalanceRuns, legendRows };
  if (typeof document === "undefined") return pure;

  /* ---------------- browser renderers ---------------- */
  function cssVar(name, fallback) {
    try {
      const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
      return v || fallback;
    } catch (e) { return fallback; }
  }
  function colors() {
    return {
      grid: "rgba(255,255,255,.08)",
      axis: cssVar("--faint", "#9a9aa3"),
      text: cssVar("--muted", "#a1a1aa"),
      up: cssVar("--green", "#22c55e"),
      down: cssVar("--red", "#f43f5e"),
      sellPurple: cssVar("--sell-purple", "#a855f7"),
      accent: cssVar("--accent", "#ff7a1a"),
      amber: cssVar("--amber", "#f59e0b"),
      cross: "rgba(241,241,240,.45)",
      panel: cssVar("--panel", "#131211")
    };
  }
  const C = colors();
  const FONT = "11px 'JetBrains Mono', ui-monospace, Menlo, monospace";
  const FONT_B = "600 10.5px 'JetBrains Mono', ui-monospace, monospace";

  function setup(cv, height) {
    /* DPR cap 2: uncapped 3x phones paid 9x pixels per redraw. */
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth || (cv.parentElement && cv.parentElement.clientWidth) || 800;
    const h = height || cv.clientHeight || 320;
    cv.style.height = h + "px";
    /* Only realloc the backing store when size actually changes. */
    if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
    if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }
  /* Redraw on container resize (debounced), once per canvas. */
  function onResize(cv, redraw) {
    cv.__fftRedraw = redraw;
    if (cv.__fftRO || typeof ResizeObserver === "undefined") return;
    let lastW = cv.clientWidth, timer = null;
    cv.__fftRO = new ResizeObserver(() => {
      if (!document.body.contains(cv)) { /* route changed: stop leaking */
        cv.__fftRO.disconnect(); cv.__fftRO = null; return;
      }
      if (Math.abs(cv.clientWidth - lastW) < 4) return;
      lastW = cv.clientWidth;
      clearTimeout(timer);
      timer = setTimeout(() => { if (document.body.contains(cv) && cv.__fftRedraw) cv.__fftRedraw(); }, 120);
    });
    cv.__fftRO.observe(cv);
  }
  function tooltipEl(cv) {
    const parent = cv.parentElement;
    if (!parent) return null;
    if (getComputedStyle(parent).position === "static") parent.style.position = "relative";
    let tip = parent.querySelector(":scope > .chart-tip");
    if (!tip) { tip = document.createElement("div"); tip.className = "chart-tip"; parent.appendChild(tip); }
    return tip;
  }
  function attachHover(cv, handler) {
    if (cv.__fftHover) cv.removeEventListener("pointermove", cv.__fftHover);
    if (cv.__fftLeave) cv.removeEventListener("pointerleave", cv.__fftLeave);
    const tip = tooltipEl(cv);
    let queued = false, lastEvent = null, tipW = 0, tipH = 0, lastHtml = null;
    const run = () => {
      queued = false;
      if (!lastEvent) return;
      const e = lastEvent; lastEvent = null;
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      const html = handler(x, y);
      if (tip) {
        if (html) {
          if (html !== lastHtml) { /* measure only when content changes */
            tip.innerHTML = html; lastHtml = html;
            tip.style.display = "block";
            tipW = tip.offsetWidth; tipH = tip.offsetHeight;
          } else tip.style.display = "block";
          const pw = cv.parentElement.clientWidth;
          tip.style.left = Math.min(x + 14, Math.max(0, pw - tipW - 6)) + "px";
          tip.style.top = Math.max(2, y - tipH - 10) + "px";
        } else { tip.style.display = "none"; lastHtml = null; }
      }
    };
    cv.__fftHover = e => {
      lastEvent = e;
      if (!queued) { queued = true; requestAnimationFrame(run); }
    };
    cv.__fftLeave = () => {
      lastEvent = null; lastHtml = null;
      if (tip) tip.style.display = "none"; handler(-1, -1);
    };
    cv.addEventListener("pointermove", cv.__fftHover);
    cv.addEventListener("pointerleave", cv.__fftLeave);
  }
  function drawLegend(ctx, items, x, y, maxW) {
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    const rows = legendRows(items, s => ctx.measureText(s).width, maxW);
    rows.forEach((row, ri) => {
      row.forEach(it => {
        const lx = x + it.x, ly = y + ri * 15;
        ctx.fillStyle = it.color; ctx.fillRect(lx, ly - 7, 14, 3);
        ctx.fillStyle = C.text; ctx.textAlign = "left";
        ctx.fillText(it.label, lx + 19, ly - 3);
      });
    });
    return Math.max(1, rows.length) * 15;
  }
  function legendHeight(items, maxW) {
    /* estimate without a ctx: ~6.2px/char at 11px semibold */
    return Math.max(1, legendRows(items, s => s.length * 6.2, maxW).length) * 15;
  }
  /* Horizontal level lines with de-collided right-edge labels. Labels sit
     inside the plot (left of any profile panel); a leader tick connects a
     displaced label back to its true price. Off-chart levels get an edge
     tag with an arrow instead of stretching the domain. */
  function drawHLines(ctx, plot, y, lines, labelRightX) {
    const inside = [], outside = [];
    (lines || []).forEach(l => {
      if (!isFinite(l.value)) return;
      const yy = y(l.value);
      if (yy < plot.y - 1 || yy > plot.y + plot.h + 1) outside.push({ ...l, yy });
      else inside.push({ ...l, yy });
    });
    inside.forEach(l => {
      ctx.strokeStyle = l.color || C.amber; ctx.lineWidth = l.width || 1;
      ctx.setLineDash(l.dash === false ? [] : (l.dash || [5, 4]));
      ctx.beginPath(); ctx.moveTo(plot.x, l.yy); ctx.lineTo(plot.x + plot.w, l.yy); ctx.stroke();
      ctx.setLineDash([]);
    });
    const labeled = inside.filter(l => l.label);
    if (labeled.length) {
      ctx.font = FONT_B;
      const centers = deCollideLabels(labeled.map(l => ({ y: l.yy, h: 16 })), 2, plot.y + 8, plot.y + plot.h - 8);
      labeled.forEach((l, i) => {
        const tw = ctx.measureText(l.label).width + 10;
        const bx = (labelRightX || plot.x + plot.w) - tw - 2, by = centers[i] - 8;
        if (Math.abs(centers[i] - l.yy) > 3) {
          ctx.strokeStyle = l.color || C.amber; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(bx + tw, centers[i]); ctx.lineTo(bx + tw + 2, l.yy); ctx.stroke();
        }
        ctx.fillStyle = l.color || C.amber;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(bx, by, tw, 16, 3); else ctx.rect(bx, by, tw, 16);
        ctx.fill();
        ctx.fillStyle = "#0a101c"; ctx.textAlign = "left";
        ctx.fillText(l.label, bx + 5, centers[i] + 3.5);
      });
    }
    outside.filter(l => l.label).forEach(l => {
      const above = l.yy < plot.y;
      const ey = above ? plot.y + 9 : plot.y + plot.h - 9;
      ctx.font = FONT_B;
      const label = (above ? "↑ " : "↓ ") + l.label;
      const tw = ctx.measureText(label).width + 10;
      const bx = (labelRightX || plot.x + plot.w) - tw - 2;
      ctx.fillStyle = l.color || C.amber;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, ey - 8, tw, 16, 3); else ctx.rect(bx, ey - 8, tw, 16);
      ctx.fill();
      ctx.fillStyle = "#0a101c"; ctx.textAlign = "left";
      ctx.fillText(label, bx + 5, ey + 3.5);
    });
    ctx.lineWidth = 1;
  }
  /* Price tag in the axis gutter (last price / crosshair). */
  function gutterTag(ctx, gutterX, gutterW, cy, text, color) {
    ctx.font = FONT_B;
    const tw = Math.min(gutterW - 2, ctx.measureText(text).width + 10);
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(gutterX + 1, cy - 8, tw, 16, 3); else ctx.rect(gutterX + 1, cy - 8, tw, 16);
    ctx.fill();
    ctx.fillStyle = "#0a101c"; ctx.textAlign = "left";
    ctx.fillText(text, gutterX + 6, cy + 3.5);
  }
  function drawAxes(ctx, plot, ticks, y, yFmt, times, gutterX, skipNearY) {
    ctx.font = FONT; ctx.lineWidth = 1;
    ticks.forEach(v => {
      const yy = Math.round(y(v)) + 0.5;
      ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(plot.x, yy); ctx.lineTo(plot.x + plot.w, yy); ctx.stroke();
      if (skipNearY !== undefined && Math.abs(yy - skipNearY) < 10) return;
      ctx.fillStyle = C.axis; ctx.textAlign = "left";
      ctx.fillText(yFmt(v), gutterX + 6, yy + 3.5);
    });
    if (times && times.length) {
      const span = times[times.length - 1] - times[0];
      ctx.fillStyle = C.axis; ctx.font = FONT;
      const target = plot.w > 900 ? 7 : plot.w > 560 ? 5 : 4;
      let lastRight = -Infinity;
      timeTickIndices(times.length, target).forEach(i => {
        const label = fmtTime(times[i], span);
        const tw = ctx.measureText(label).width;
        const rawX = plot.x + (times.length === 1 ? plot.w / 2 : plot.w * i / (times.length - 1));
        const x = clampLabelX(rawX, tw, plot.x, plot.x + plot.w);
        if (x - tw / 2 < lastRight + 8) return; /* would collide */
        lastRight = x + tw / 2;
        ctx.textAlign = "center";
        ctx.fillText(label, x, plot.y + plot.h + 16);
      });
      ctx.textAlign = "left";
    }
  }

  /* Candlestick chart: volume subplot, overlays (right-aligned), graded
     zone bands, level lines, volume-profile side panel, whale bubbles,
     markers, session vlines, crosshair with axis tags + tooltip. */
  function drawCandles(cv, klines, opts) {
    opts = opts || {};
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height);
      const data = klines.slice(-(opts.window || 110));
      if (!data.length) {
        ctx.fillStyle = C.axis; ctx.font = FONT;
        ctx.fillText("No candle data", 12, 24);
        return null;
      }
      const overlaysAll = (opts.overlays || []).map(o => ({ ...o, data: alignToWindow(o.data, data.length) }));
      const legendItems = overlaysAll.concat(opts.profile ? [{ label: "Volume profile", color: C.accent }] : []);
      const topPad = opts.legend === false ? 8 : legendHeight(legendItems, w - 90) + 6;
      const profileW = opts.profile ? Math.max(70, Math.min(150, w * 0.2)) : 0;
      /* measure the gutter from the tick labels we will actually draw */
      const levels = (opts.hlines || []).map(l => l.value)
        .concat((opts.zones || []).flatMap(z => [z.from, z.to]));
      const dom = candleDomain(data, levels, opts.levelReach === undefined ? 0.28 : opts.levelReach);
      const ticks = niceTicks(dom.min, dom.max, 6);
      ctx.font = FONT;
      const gutterW = axisGutter(ticks.map(fmtPrice).concat([fmtPrice(data[data.length - 1].close)]),
        s => ctx.measureText(s).width, 52, 104);
      const gutterX = w - gutterW;
      const plot = { x: 6, y: topPad, w: gutterX - profileW - 6, h: h - topPad - 24 };
      const volH = opts.volume === false ? 0 : Math.round(plot.h * 0.15);
      const pricePlot = { ...plot, h: plot.h - (volH ? volH + 8 : 0) };
      const y = linearScale(ticks[0], ticks[ticks.length - 1], pricePlot.y + pricePlot.h, pricePlot.y);
      const slot = pricePlot.w / data.length;
      const x = i => pricePlot.x + slot * (i + 0.5);
      const last = data[data.length - 1];
      const lastY = y(last.close);
      drawAxes(ctx, pricePlot, ticks, y, fmtPrice, data.map(c => c.time), gutterX,
        opts.lastPrice === false ? undefined : lastY);
      /* zone bands behind candles */
      (opts.zones || []).forEach(z => {
        const y1 = y(Math.max(z.from, z.to)), y2 = y(Math.min(z.from, z.to));
        const top = Math.max(pricePlot.y, y1), bot = Math.min(pricePlot.y + pricePlot.h, y2);
        if (bot <= top) return;
        ctx.fillStyle = z.color || "rgba(245,181,68,.13)";
        ctx.fillRect(pricePlot.x, top, pricePlot.w, bot - top);
        if (z.label) {
          ctx.font = FONT_B; ctx.fillStyle = z.labelColor || C.amber; ctx.textAlign = "left";
          ctx.fillText(z.label, pricePlot.x + 6, top + 13);
        }
      });
      /* session / event vlines */
      (opts.vlines || []).forEach(v => {
        let i = v.i;
        if (i === undefined && v.time !== undefined) {
          i = data.findIndex(c => c.time >= v.time);
          if (i < 0) return;
        }
        if (i === undefined || i < 0 || i >= data.length) return;
        ctx.strokeStyle = v.color || "rgba(148,163,184,.4)"; ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(x(i) - slot / 2, pricePlot.y); ctx.lineTo(x(i) - slot / 2, plot.y + plot.h); ctx.stroke();
        ctx.setLineDash([]);
        if (v.label) { ctx.font = FONT; ctx.fillStyle = C.axis; ctx.fillText(v.label, x(i) - slot / 2 + 3, pricePlot.y + 11); }
      });
      /* volume subplot */
      if (volH) {
        const maxV = Math.max.apply(null, data.map(c => c.volume).concat([0])) || 1;
        const volTop = plot.y + plot.h - volH;
        data.forEach((c, i) => {
          const bh = Math.max(1, c.volume / maxV * volH);
          ctx.fillStyle = c.close >= c.open ? "rgba(22,199,132,.45)" : "rgba(234,57,67,.45)";
          ctx.fillRect(pricePlot.x + slot * i + slot * 0.16, plot.y + plot.h - bh, Math.max(1, slot * 0.68), bh);
        });
        ctx.fillStyle = C.axis; ctx.font = FONT; ctx.textAlign = "right";
        ctx.fillText("Vol " + fmtCompact(maxV), pricePlot.x + pricePlot.w - 4, volTop + 11);
        ctx.textAlign = "left";
      }
      /* volume profile side panel, same price scale, left of the gutter */
      if (opts.profile && opts.profile.bins && opts.profile.bins.length) {
        const px = pricePlot.x + pricePlot.w + 3;
        const bars = profileLayout(opts.profile.bins, pricePlot, y, profileW - 8);
        bars.forEach((b, i) => {
          const bin = opts.profile.bins[i];
          const inValue = bin.price <= opts.profile.vah && bin.price >= opts.profile.val;
          const isPoc = Math.abs(bin.price - opts.profile.poc) < 1e-9 ||
            (bin.low <= opts.profile.poc && opts.profile.poc <= bin.high);
          if (b.buyW + b.sellW > 0) {
            ctx.fillStyle = isPoc ? C.amber : "rgba(22,199,132,.55)";
            ctx.fillRect(px, b.yTop, Math.max(1, b.buyW), Math.max(1, b.height - 0.5));
            ctx.fillStyle = isPoc ? C.amber : "rgba(168,85,247,.55)";
            ctx.fillRect(px + b.buyW, b.yTop, Math.max(1, b.sellW), Math.max(1, b.height - 0.5));
          } else {
            ctx.fillStyle = isPoc ? C.amber : inValue ? "rgba(34,211,238,.55)" : "rgba(100,130,170,.35)";
            ctx.fillRect(px, b.yTop, Math.max(1, b.w), Math.max(1, b.height - 0.5));
          }
        });
        ctx.strokeStyle = "rgba(148,163,184,.25)";
        ctx.beginPath(); ctx.moveTo(px - 2, pricePlot.y); ctx.lineTo(px - 2, pricePlot.y + pricePlot.h); ctx.stroke();
      }
      /* candles */
      candleLayout(data, pricePlot, y).forEach(g => {
        ctx.strokeStyle = ctx.fillStyle = g.up ? C.up : C.down;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(g.cx, g.wickTop); ctx.lineTo(g.cx, g.wickBot); ctx.stroke();
        ctx.fillRect(g.x, g.top, g.w, g.height);
      });
      /* overlays */
      overlaysAll.forEach(o => {
        ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 1.6;
        ctx.setLineDash(o.dash || []);
        ctx.beginPath();
        let started = false;
        o.data.forEach((v, i) => {
          if (!isFinite(v)) { started = false; return; }
          started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true;
        });
        ctx.stroke(); ctx.setLineDash([]);
      });
      ctx.lineWidth = 1;
      /* whale bubbles */
      (opts.bubbles || []).forEach(b => {
        if (b.i < 0 || b.i >= data.length || !isFinite(b.price)) return;
        const r = Math.max(4, Math.min(17, 3 + Math.sqrt(Math.abs(b.usd || 0) / 1e6) * 1.6));
        ctx.beginPath(); ctx.arc(x(b.i), y(b.price), r, 0, 7);
        ctx.fillStyle = b.side === "sell" ? "rgba(168,85,247,.4)" : "rgba(22,199,132,.4)";
        ctx.fill();
        ctx.strokeStyle = b.side === "sell" ? C.sellPurple : C.up; ctx.stroke();
      });
      (opts.markers || []).forEach(m => {
        if (m.i < 0 || m.i >= data.length) return;
        const yy = y(m.price) + (m.up ? 12 : -12);
        ctx.fillStyle = m.up ? C.up : C.down;
        ctx.beginPath();
        ctx.moveTo(x(m.i), yy + (m.up ? -5 : 5));
        ctx.lineTo(x(m.i) - 4.5, yy + (m.up ? 3 : -3));
        ctx.lineTo(x(m.i) + 4.5, yy + (m.up ? 3 : -3));
        ctx.closePath(); ctx.fill();
      });
      drawHLines(ctx, pricePlot, y, opts.hlines || [], pricePlot.x + pricePlot.w);
      if (opts.lastPrice !== false && lastY >= pricePlot.y && lastY <= pricePlot.y + pricePlot.h) {
        ctx.strokeStyle = last.close >= last.open ? C.up : C.down;
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(pricePlot.x, lastY); ctx.lineTo(gutterX, lastY); ctx.stroke();
        ctx.setLineDash([]);
        gutterTag(ctx, gutterX, gutterW, lastY, fmtPrice(last.close),
          last.close >= last.open ? C.up : C.down);
      }
      if (opts.legend !== false) drawLegend(ctx, legendItems, plot.x + 2, 13, w - 90);
      const geom = { ctx, w, h, data, plot, pricePlot, y, x, slot, gutterX, gutterW, ticks };
      if (opts.onDraw) opts.onDraw(geom);
      if (hover && hover.i >= 0 && data[hover.i]) {
        const cx = x(hover.i);
        ctx.strokeStyle = C.cross; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx, pricePlot.y); ctx.lineTo(cx, plot.y + plot.h); ctx.stroke();
        if (hover.y >= pricePlot.y && hover.y <= pricePlot.y + pricePlot.h) {
          ctx.beginPath(); ctx.moveTo(pricePlot.x, hover.y); ctx.lineTo(gutterX, hover.y); ctx.stroke();
          const pv = ticks[0] + (pricePlot.y + pricePlot.h - hover.y) / pricePlot.h * (ticks[ticks.length - 1] - ticks[0]);
          gutterTag(ctx, gutterX, gutterW, hover.y, fmtPrice(pv), "#334155");
        }
        ctx.setLineDash([]);
      }
      return geom;
    };
    let state = draw(null);
    onResize(cv, () => { state = draw(null); });
    attachHover(cv, (px, py) => {
      if (px < 0 || !state) { draw(null); return null; }
      const i = nearestIndex(px, state.pricePlot, state.data.length);
      state = draw({ i, y: py });
      const c = state.data[i];
      const chg = (c.close / c.open - 1) * 100;
      const ov = (opts.overlays || []).map(o => ({ ...o, data: alignToWindow(o.data, state.data.length) }))
        .filter(o => isFinite(o.data[i]))
        .map(o => `<br><span style="color:${o.color}">●</span> ${o.label || ""} ${fmtPrice(o.data[i])}`).join("");
      return `<b>${fmtTime(c.time, 36e5)}</b> <span class="${chg >= 0 ? "pos" : "neg"}">${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%</span>` +
        `<br>O ${fmtPrice(c.open)} · H ${fmtPrice(c.high)}<br>L ${fmtPrice(c.low)} · C ${fmtPrice(c.close)}` +
        `<br>Vol ${fmtCompact(c.volume)}${ov}`;
    });
    return { redraw: () => { state = draw(null); } };
  }

  /* Multi-series line/bar chart: nice ticks, shaded bands, level lines
     with de-collided labels, crosshair + tooltip. Series right-aligned. */
  function drawLines(cv, series, opts) {
    opts = opts || {};
    const n = Math.max.apply(null, series.map(s => s.data.length).concat([0]));
    const aligned = series.map(s => ({ ...s, data: alignToWindow(s.data, n) }));
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height);
      const legendItems = aligned.filter(s => s.label);
      const topPad = opts.legend === false ? 8 : legendHeight(legendItems, w - 90) + 6;
      const vals = aligned.flatMap(s => s.data);
      const include = (opts.hlines || []).map(l => l.value);
      const [min, max] = domain(vals, { include, zero: opts.zero, min: opts.min, max: opts.max });
      const ticks = niceTicks(min, max, 6);
      const yFmt = opts.yFmt || fmtCompact;
      ctx.font = FONT;
      const gutterW = axisGutter(ticks.map(yFmt), s => ctx.measureText(s).width, 46, 104);
      const gutterX = w - gutterW;
      const plot = { x: 6, y: topPad, w: gutterX - 6, h: h - topPad - 24 };
      const y = linearScale(ticks[0], ticks[ticks.length - 1], plot.y + plot.h, plot.y);
      const x = i => plot.x + (n <= 1 ? plot.w / 2 : plot.w * i / (n - 1));
      /* shaded bands (e.g. RSI 70–100 / 0–30) */
      (opts.bands || []).forEach(b => {
        const y1 = Math.max(plot.y, y(Math.max(b.from, b.to)));
        const y2 = Math.min(plot.y + plot.h, y(Math.min(b.from, b.to)));
        if (y2 <= y1) return;
        ctx.fillStyle = b.color || "rgba(148,163,184,.08)";
        ctx.fillRect(plot.x, y1, plot.w, y2 - y1);
      });
      drawAxes(ctx, plot, ticks, y, yFmt, opts.times || null, gutterX);
      if (ticks[0] < 0 && ticks[ticks.length - 1] > 0) {
        ctx.strokeStyle = "rgba(226,232,240,.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(plot.x, y(0)); ctx.lineTo(plot.x + plot.w, y(0)); ctx.stroke();
      }
      drawHLines(ctx, plot, y, opts.hlines || [], plot.x + plot.w);
      const slot = n > 1 ? plot.w / (n - 1) : plot.w;
      aligned.forEach((s, si) => {
        if (s.type === "bar") {
          const bw = Math.max(1, Math.min(10, slot * 0.7));
          s.data.forEach((v, i) => {
            if (!isFinite(v)) return;
            const top = y(Math.max(v, 0)), bot = y(Math.min(v, 0));
            ctx.fillStyle = typeof s.color === "function" ? s.color(v, i) : s.color;
            ctx.fillRect(x(i) - bw / 2, top, bw, Math.max(1, bot - top));
          });
          return;
        }
        if ((opts.fillFirst && si === 0) || s.type === "area") {
          const base = y(Math.max(ticks[0], Math.min(0, ticks[ticks.length - 1])));
          ctx.beginPath(); let started = false, lastX = plot.x, firstX = plot.x;
          s.data.forEach((v, i) => { if (!isFinite(v)) return;
            if (!started) firstX = x(i);
            started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; lastX = x(i); });
          ctx.lineTo(lastX, base); ctx.lineTo(firstX, base); ctx.closePath();
          ctx.fillStyle = s.fill || "rgba(34,211,238,.12)"; ctx.fill();
        }
        ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 1.7;
        ctx.setLineDash(s.dash || []);
        ctx.beginPath();
        let started = false;
        s.data.forEach((v, i) => { if (!isFinite(v)) { started = false; return; }
          started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
        ctx.stroke(); ctx.setLineDash([]);
        if (s.dots) {
          s.dots.forEach(d => { const v = s.data[d.i]; if (!isFinite(v)) return;
            ctx.fillStyle = d.up ? C.up : C.down;
            ctx.strokeStyle = "#0a101c"; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(x(d.i), y(v) + (d.up ? 10 : -10), 3.6, 0, 7); ctx.fill(); ctx.stroke(); });
        }
      });
      ctx.lineWidth = 1;
      if (opts.legend !== false) drawLegend(ctx, legendItems, plot.x + 2, 13, w - 90);
      if (hover && hover.i >= 0 && n > 0) {
        ctx.strokeStyle = C.cross; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(x(hover.i), plot.y); ctx.lineTo(x(hover.i), plot.y + plot.h); ctx.stroke();
        ctx.setLineDash([]);
        aligned.forEach(s => { if (s.type !== "bar" && isFinite(s.data[hover.i])) {
          ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x(hover.i), y(s.data[hover.i]), 3.4, 0, 7); ctx.fill(); } });
      }
      return { plot, x, y, gutterX };
    };
    let state = draw(null);
    onResize(cv, () => { state = draw(null); });
    attachHover(cv, (px, py) => {
      if (px < 0 || !state || n === 0) { draw(null); return null; }
      const i = Math.max(0, Math.min(n - 1, Math.round((px - state.plot.x) / state.plot.w * (n - 1))));
      state = draw({ i, y: py });
      const when = opts.times && opts.times[i] ? `<b>${fmtTime(opts.times[i], 864e5)}</b><br>` : "";
      return when + aligned.filter(s => isFinite(s.data[i]))
        .map(s => `<span style="color:${typeof s.color === "string" ? s.color : C.accent}">●</span> ${s.label || ""} <b>${(opts.yFmt || fmtCompact)(s.data[i])}</b>`).join("<br>");
    });
    return { redraw: () => { state = draw(null); } };
  }

  /* Order-book depth: resting-size bars per level (bids left, asks right,
     price increasing left→right), cumulative curves, price + size axes. */
  function drawDepth(cv, bids, asks, opts) {
    opts = opts || {};
    const levels = opts.levels || 28;
    const b = (bids || []).slice(0, levels), a = (asks || []).slice(0, levels);
    const rows = b.slice().reverse().map(([p, q]) => ({ p, q, side: "bid" }))
      .concat(a.map(([p, q]) => ({ p, q, side: "ask" })));
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height);
      const plot = { x: 56, y: 20, w: w - 56 - 14, h: h - 20 - 26 };
      if (!rows.length) {
        ctx.fillStyle = C.axis; ctx.font = FONT;
        ctx.fillText("Order book unavailable from this browser right now", plot.x, 40);
        return { plot };
      }
      /* v4.3: log scale with a capped ceiling (90th percentile x2) so
         one wall no longer flattens every other level into a single
         spike; capped bars get a marker, hover shows exact size. */
      const sortedQ = rows.map(r => r.q).sort((x, y2) => x - y2);
      const p90 = sortedQ[Math.floor(sortedQ.length * 0.9)] || 0;
      const capQ = Math.max(p90 * 2, sortedQ[sortedQ.length - 1] * 0.35, 0.01);
      const logMax = Math.log1p(capQ);
      const y = v => plot.y + plot.h - plot.h * Math.min(1, Math.log1p(Math.max(0, v)) / logMax);
      ctx.font = FONT;
      [0, 0.25, 0.5, 0.75, 1].forEach(f => {
        const v = Math.expm1(logMax * f), yy = Math.round(y(v)) + 0.5;
        ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(plot.x, yy); ctx.lineTo(plot.x + plot.w, yy); ctx.stroke();
        ctx.fillStyle = C.axis; ctx.textAlign = "right"; ctx.fillText(fmtCompact(v), plot.x - 7, yy + 3.5);
      });
      ctx.textAlign = "left";
      const slot = plot.w / rows.length, midX = plot.x + slot * b.length;
      rows.forEach((r, i) => {
        const bh = Math.max(2, plot.y + plot.h - y(r.q));
        const grad = ctx.createLinearGradient(0, plot.y + plot.h - bh, 0, plot.y + plot.h);
        if (r.side === "bid") { grad.addColorStop(0, "rgba(34,197,94,.95)"); grad.addColorStop(1, "rgba(34,197,94,.35)"); }
        else { grad.addColorStop(0, "rgba(244,63,94,.95)"); grad.addColorStop(1, "rgba(244,63,94,.35)"); }
        ctx.fillStyle = i === hover ? (r.side === "bid" ? "#4ade80" : "#fda4af") : grad;
        ctx.fillRect(plot.x + slot * i + 0.5, plot.y + plot.h - bh, Math.max(1, slot - 1.5), bh);
        if (r.q > capQ) { /* capped wall marker */
          ctx.fillStyle = "#f5b544";
          ctx.fillRect(plot.x + slot * i + 0.5, plot.y + plot.h - bh - 4, Math.max(1, slot - 1.5), 2.5);
        }
      });
      const cumB = cumulativeDepth(b), cumA = cumulativeDepth(a);
      const maxCum = Math.max(cumB.length ? cumB[cumB.length - 1].cum : 0, cumA.length ? cumA[cumA.length - 1].cum : 0) || 1;
      const cy = v => plot.y + plot.h - plot.h * v / maxCum;
      const curve = (cum, startIdx, dir, color) => {
        if (!cum.length) return;
        ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.beginPath();
        cum.forEach((c, i) => {
          const idx = dir < 0 ? startIdx - i : startIdx + i;
          const x = plot.x + slot * (idx + 0.5);
          i ? ctx.lineTo(x, cy(c.cum)) : ctx.moveTo(x, cy(c.cum));
        });
        ctx.stroke(); ctx.lineWidth = 1;
      };
      curve(cumB, b.length - 1, -1, "rgba(110,255,205,.9)");
      curve(cumA, b.length, 1, "rgba(255,150,158,.9)");
      ctx.strokeStyle = "rgba(226,232,240,.5)"; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(midX, plot.y); ctx.lineTo(midX, plot.y + plot.h); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = "600 11px Inter, system-ui, sans-serif";
      ctx.fillStyle = C.up; ctx.fillText("BIDS", plot.x + 2, 14);
      ctx.fillStyle = C.down; ctx.textAlign = "right"; ctx.fillText("ASKS", plot.x + plot.w - 2, 14);
      ctx.textAlign = "left"; ctx.font = FONT; ctx.fillStyle = C.axis;
      const pickIdx = [0, Math.floor(rows.length / 4), b.length - 1, b.length,
        Math.floor(rows.length * 3 / 4), rows.length - 1].filter((v, i, arr) => v >= 0 && v < rows.length && arr.indexOf(v) === i);
      let lastRight = -Infinity;
      pickIdx.forEach(idx => {
        const label = fmtPrice(rows[idx].p), tw = ctx.measureText(label).width;
        const x = clampLabelX(plot.x + slot * (idx + 0.5), tw, plot.x, plot.x + plot.w);
        if (x - tw / 2 < lastRight + 8) return;
        lastRight = x + tw / 2;
        ctx.textAlign = "center";
        ctx.fillText(label, x, plot.y + plot.h + 17);
      });
      ctx.textAlign = "left";
      return { plot };
    };
    let state = draw(-1);
    onResize(cv, () => { state = draw(-1); });
    attachHover(cv, (x) => {
      if (x < 0 || !state || !rows.length) { draw(-1); return null; }
      const i = nearestIndex(x, state.plot, rows.length);
      state = draw(i);
      const r = rows[i];
      return `<b>${fmtPrice(r.p)}</b><br>${r.side === "bid" ? "Bid" : "Ask"} size <b>${fmtCompact(r.q)}</b><br>Value $${fmtCompact(r.p * r.q)}`;
    });
    return { redraw: () => { state = draw(-1); } };
  }

  /* Standalone volume profile: horizontal rows on a price axis, buy/sell
     split (green/purple), value-area shading, POC/VAH/VAL/HVN/LVN and
     naked-POC labels de-collided, current-price line. */
  function drawProfile(cv, profile, opts) {
    opts = opts || {};
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height || 420);
      const bins = (profile && profile.bins) || [];
      if (!bins.length) { ctx.fillStyle = C.axis; ctx.font = FONT; ctx.fillText("No profile data", 12, 24); return null; }
      const lo = bins[0].low, hi = bins[bins.length - 1].high;
      const ticks = niceTicks(lo, hi, 7);
      ctx.font = FONT;
      const gutterW = axisGutter(ticks.map(fmtPrice), s => ctx.measureText(s).width, 52, 104);
      const gutterX = w - gutterW;
      const plot = { x: 6, y: 10, w: gutterX - 6, h: h - 10 - 22 };
      const y = linearScale(ticks[0], ticks[ticks.length - 1], plot.y + plot.h, plot.y);
      /* value-area band */
      if (isFinite(profile.vah) && isFinite(profile.val)) {
        ctx.fillStyle = "rgba(34,211,238,.06)";
        ctx.fillRect(plot.x, y(profile.vah), plot.w, Math.max(0, y(profile.val) - y(profile.vah)));
      }
      drawAxes(ctx, plot, ticks, y, fmtPrice, null, gutterX);
      const maxV = Math.max.apply(null, bins.map(b => b.volume).concat([0])) || 1;
      const hvn = new Set((profile.hvn || []).map(v => +v.toFixed(10)));
      const lvn = new Set((profile.lvn || []).map(v => +v.toFixed(10)));
      bins.forEach(b => {
        const yTop = y(b.high), bh = Math.max(1, y(b.low) - y(b.high) - 0.5);
        const inValue = b.price <= profile.vah && b.price >= profile.val;
        const isPoc = b.low <= profile.poc && profile.poc <= b.high;
        const bw = b.volume / maxV * (plot.w - 130);
        if ((b.buyVolume || 0) + (b.sellVolume || 0) > 0) {
          const buyW = (b.buyVolume || 0) / maxV * (plot.w - 130);
          const sellW = (b.sellVolume || 0) / maxV * (plot.w - 130);
          ctx.fillStyle = isPoc ? C.amber : "rgba(22,199,132,.6)";
          ctx.fillRect(plot.x, yTop, Math.max(1, buyW), bh);
          ctx.fillStyle = isPoc ? C.amber : "rgba(168,85,247,.6)";
          ctx.fillRect(plot.x + buyW, yTop, Math.max(1, sellW), bh);
        } else {
          ctx.fillStyle = isPoc ? C.amber : inValue ? "rgba(34,211,238,.55)" : "rgba(100,130,170,.35)";
          ctx.fillRect(plot.x, yTop, Math.max(1, bw), bh);
        }
        if (hvn.has(+b.price.toFixed(10)) || lvn.has(+b.price.toFixed(10))) {
          ctx.fillStyle = hvn.has(+b.price.toFixed(10)) ? C.accent : C.axis;
          ctx.beginPath(); ctx.arc(plot.x + bw + 8, yTop + bh / 2, 2.6, 0, 7); ctx.fill();
        }
      });
      const lines = [
        { value: profile.poc, color: C.amber, label: "POC " + fmtPrice(profile.poc), dash: false },
        { value: profile.vah, color: C.accent, label: "VAH " + fmtPrice(profile.vah) },
        { value: profile.val, color: C.accent, label: "VAL " + fmtPrice(profile.val) }
      ].concat((opts.naked || []).filter(p => p >= ticks[0] && p <= ticks[ticks.length - 1])
        .map(p => ({ value: p, color: C.sellPurple, label: "Naked POC " + fmtPrice(p) })))
       .concat(opts.prev ? [
        { value: opts.prev.poc, color: "rgba(245,181,68,.6)", label: "Prev POC " + fmtPrice(opts.prev.poc) },
        { value: opts.prev.vah, color: "rgba(34,211,238,.5)", label: "Prev VAH " + fmtPrice(opts.prev.vah) },
        { value: opts.prev.val, color: "rgba(34,211,238,.5)", label: "Prev VAL " + fmtPrice(opts.prev.val) }
       ] : []);
      drawHLines(ctx, plot, y, lines, plot.x + plot.w);
      if (isFinite(opts.price)) {
        const py = y(opts.price);
        if (py >= plot.y && py <= plot.y + plot.h) {
          ctx.strokeStyle = C.text; ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.moveTo(plot.x, py); ctx.lineTo(gutterX, py); ctx.stroke(); ctx.setLineDash([]);
          gutterTag(ctx, gutterX, gutterW, py, fmtPrice(opts.price), "#334155");
        }
      }
      ctx.fillStyle = C.axis; ctx.font = FONT; ctx.textAlign = "left";
      const splitKnown = profile.buySellKnown !== undefined ? !!profile.buySellKnown
        : bins.some(b => (b.buyVolume || 0) + (b.sellVolume || 0) > 0);
      let caption = splitKnown
        ? "Volume →  (green buy · purple sell · ● HVN/LVN)"
        : "Volume →  (buy/sell split unavailable on this venue · ● HVN/LVN)";
      while (caption.length > 12 && ctx.measureText(caption).width > w - 16) caption = caption.slice(0, -2);
      ctx.fillText(caption, plot.x + 2, h - 6);
      if (hover && hover.y >= plot.y && hover.y <= plot.y + plot.h) {
        const pv = ticks[0] + (plot.y + plot.h - hover.y) / plot.h * (ticks[ticks.length - 1] - ticks[0]);
        const bin = bins.reduce((best, b) => Math.abs(b.price - pv) < Math.abs(best.price - pv) ? b : best, bins[0]);
        return { bin };
      }
      return { plot, y };
    };
    let state = draw(null);
    onResize(cv, () => { state = draw(null); });
    attachHover(cv, (px, py) => {
      if (px < 0) { draw(null); return null; }
      const r = draw({ y: py });
      if (!r || !r.bin) return null;
      const b = r.bin, total = (profile.total || binsTotal(profile));
      return `<b>${fmtPrice(b.price)}</b><br>Volume ${fmtCompact(b.volume)}${total ? " (" + (b.volume / total * 100).toFixed(1) + "%)" : ""}` +
        ((b.buyVolume || b.sellVolume) ? `<br><span class="pos">Buy ${fmtCompact(b.buyVolume || 0)}</span> · <span style="color:${C.sellPurple}">Sell ${fmtCompact(b.sellVolume || 0)}</span>` : "");
    });
    function binsTotal(p) { return (p.bins || []).reduce((a, b) => a + b.volume, 0); }
    return { redraw: () => { state = draw(null); } };
  }

  /* TPO letter profile: one row per price bin, letters left→right in
     time order, POC row highlighted, value area shaded, IB bracket. */
  function drawTPO(cv, rows, opts) {
    opts = opts || {};
    const draw = () => {
      const { ctx, w, h } = setup(cv, opts.height || 460);
      const data = (rows || []).filter(r => r.letters);
      if (!data.length) { ctx.fillStyle = C.axis; ctx.font = FONT; ctx.fillText("No TPO data", 12, 24); return null; }
      ctx.font = FONT;
      const gutterW = axisGutter(data.map(r => fmtPrice(r.price)), s => ctx.measureText(s).width, 52, 104);
      const rowH = Math.max(11, Math.min(20, (h - 34) / data.length));
      const plot = { x: gutterW + 6, y: 8, w: w - gutterW - 90, h: rowH * data.length };
      const sorted = data.slice().sort((a, b) => b.price - a.price);
      sorted.forEach((r, i) => {
        const yy = plot.y + i * rowH;
        const inValue = isFinite(opts.vah) && r.price <= opts.vah && r.price >= opts.val;
        const isPoc = opts.poc !== undefined && Math.abs(r.price - opts.poc) < 1e-9;
        if (inValue) { ctx.fillStyle = "rgba(34,211,238,.07)"; ctx.fillRect(plot.x - 4, yy, plot.w, rowH); }
        if (isPoc) { ctx.fillStyle = "rgba(245,181,68,.16)"; ctx.fillRect(plot.x - 4, yy, plot.w, rowH); }
        ctx.font = FONT; ctx.fillStyle = isPoc ? C.amber : C.axis; ctx.textAlign = "right";
        ctx.fillText(fmtPrice(r.price), gutterW - 2, yy + rowH - 3);
        ctx.textAlign = "left";
        ctx.font = "600 " + Math.min(13, rowH - 1) + "px 'JetBrains Mono', monospace";
        const chars = String(r.letters).split("");
        chars.forEach((ch, ci) => {
          ctx.fillStyle = r.single ? C.sellPurple : isPoc ? C.amber : inValue ? C.accent : C.text;
          ctx.fillText(ch, plot.x + ci * 11, yy + rowH - 3);
        });
        if (isPoc) { ctx.fillStyle = C.amber; ctx.font = FONT_B; ctx.fillText("← POC", plot.x + chars.length * 11 + 8, yy + rowH - 3); }
        if (r.poorHigh) { ctx.fillStyle = C.down; ctx.font = FONT_B; ctx.fillText("poor high", plot.x + chars.length * 11 + 8, yy + rowH - 3); }
        if (r.poorLow) { ctx.fillStyle = C.up; ctx.font = FONT_B; ctx.fillText("poor low", plot.x + chars.length * 11 + 8, yy + rowH - 3); }
      });
      /* initial-balance bracket on the right */
      if (isFinite(opts.ibHi) && isFinite(opts.ibLo)) {
        const yOf = p => {
          const i = sorted.findIndex(r => Math.abs(r.price - p) === Math.min.apply(null, sorted.map(r => Math.abs(r.price - p))));
          return plot.y + Math.max(0, i) * rowH + rowH / 2;
        };
        const bx = w - 74, y1 = yOf(opts.ibHi), y2 = yOf(opts.ibLo);
        ctx.strokeStyle = C.amber; ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(bx, y1); ctx.lineTo(bx + 8, y1); ctx.lineTo(bx + 8, y2); ctx.lineTo(bx, y2);
        ctx.stroke(); ctx.lineWidth = 1;
        ctx.fillStyle = C.amber; ctx.font = FONT_B; ctx.textAlign = "left";
        ctx.fillText("IB", bx + 12, (y1 + y2) / 2 + 3);
      }
      if (isFinite(opts.price)) {
        const i = sorted.findIndex(r => Math.abs(r.price - opts.price) === Math.min.apply(null, sorted.map(r => Math.abs(r.price - opts.price))));
        if (i >= 0) {
          const yy = plot.y + i * rowH + rowH / 2;
          ctx.strokeStyle = C.text; ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.moveTo(plot.x - 4, yy); ctx.lineTo(w - 80, yy); ctx.stroke(); ctx.setLineDash([]);
          ctx.fillStyle = C.text; ctx.font = FONT_B;
          ctx.fillText(fmtPrice(opts.price), w - 76, yy - 6);
        }
      }
      ctx.fillStyle = C.axis; ctx.font = FONT; ctx.textAlign = "left";
      ctx.fillText(opts.caption || "Each letter = one 30-minute period · shaded = value area", plot.x, plot.y + plot.h + 18);
      return { plot };
    };
    draw(); onResize(cv, draw);
    return { redraw: draw };
  }

  function sparkline(cv, data, color) {
    const draw = () => {
      const { ctx, w, h } = setup(cv, cv.clientHeight || 34);
      const vals = data.filter(isFinite); if (vals.length < 2) return;
      const [min, max] = domain(vals, { pad: 0.12 });
      const y = linearScale(min, max, h - 3, 3);
      const x = i => 2 + (w - 4) * i / (data.length - 1);
      ctx.beginPath(); let started = false;
      data.forEach((v, i) => { if (!isFinite(v)) return;
        started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
      ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.lineTo(x(data.length - 1), h); ctx.lineTo(x(0), h); ctx.closePath();
      ctx.fillStyle = color + "22"; ctx.fill();
    };
    draw(); onResize(cv, draw);
  }

  return Object.assign({}, pure, { setup, onResize, attachHover, drawCandles, drawLines,
    drawDepth, drawProfile, drawTPO, sparkline, colors, cssVar, COLORS: C });
});
