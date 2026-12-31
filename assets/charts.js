/* FFT chart engine v3 — one correct, HiDPI, axis-aware chart component
   reused by every tool. Pure math is UMD-exported for Node tests; the
   canvas renderers attach to window.FFT_CHARTS in the browser. */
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
    const bodyW = Math.max(1, Math.min(14, slot * 0.68));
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
  /* Profile bars mapped onto the SAME price scale as the candles. */
  function profileLayout(bins, plot, y, maxBarW) {
    const maxV = Math.max.apply(null, bins.map(b => b.volume).concat([0])) || 1;
    return bins.map(b => ({
      yTop: y(b.high), height: Math.max(1, y(b.low) - y(b.high)),
      w: b.volume / maxV * maxBarW, price: b.price, volume: b.volume
    }));
  }
  function nearestIndex(x, plot, n) {
    if (n <= 0) return -1;
    const i = Math.floor((x - plot.x) / (plot.w / n));
    return Math.max(0, Math.min(n - 1, i));
  }

  const pure = { tickStep, niceTicks, domain, linearScale, fmtPrice, fmtCompact,
    fmtTime, timeTickIndices, alignToWindow, candleLayout, cumulativeDepth,
    profileLayout, nearestIndex };
  if (typeof document === "undefined") return pure;

  /* ---------------- browser renderers ---------------- */
  const C = { grid: "rgba(148,163,184,.13)", axis: "#7d8ea8", text: "#aebdd2",
    up: "#16c784", down: "#ea3943", accent: "#22d3ee", amber: "#f5b544",
    bg: "rgba(10,16,28,.0)", cross: "rgba(226,232,240,.45)" };
  const FONT = "11px 'JetBrains Mono', ui-monospace, Menlo, monospace";

  function setup(cv, height) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || (cv.parentElement && cv.parentElement.clientWidth) || 800;
    const h = height || cv.clientHeight || 320;
    cv.style.height = h + "px";
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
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
    cv.__fftHover = e => {
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      const html = handler(x, y);
      if (tip) {
        if (html) {
          tip.innerHTML = html; tip.style.display = "block";
          const pw = cv.parentElement.clientWidth;
          tip.style.left = Math.min(x + 14, Math.max(0, pw - tip.offsetWidth - 6)) + "px";
          tip.style.top = Math.max(2, y - tip.offsetHeight - 10) + "px";
        } else tip.style.display = "none";
      }
    };
    cv.__fftLeave = () => { if (tip) tip.style.display = "none"; handler(-1, -1); };
    cv.addEventListener("pointermove", cv.__fftHover);
    cv.addEventListener("pointerleave", cv.__fftLeave);
  }
  function axes(ctx, plot, yTicks, y, yFmt, times) {
    ctx.font = FONT; ctx.lineWidth = 1;
    yTicks.forEach(v => {
      const yy = Math.round(y(v)) + 0.5;
      ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(plot.x, yy); ctx.lineTo(plot.x + plot.w, yy); ctx.stroke();
      ctx.fillStyle = C.axis; ctx.textAlign = "left";
      ctx.fillText(yFmt(v), plot.x + plot.w + 7, yy + 3.5);
    });
    if (times && times.length) {
      const span = times[times.length - 1] - times[0];
      ctx.fillStyle = C.axis;
      timeTickIndices(times.length, plot.w > 640 ? 6 : 4).forEach(i => {
        const x = plot.x + plot.w * (times.length === 1 ? 0.5 : i / (times.length - 1));
        ctx.textAlign = i === 0 ? "left" : i === times.length - 1 ? "right" : "center";
        ctx.fillText(fmtTime(times[i], span), x, plot.y + plot.h + 16);
      });
    }
    ctx.textAlign = "left";
  }
  function legend(ctx, items, x, y) {
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    let lx = x;
    items.forEach(it => {
      if (!it.label) return;
      ctx.fillStyle = it.color; ctx.fillRect(lx, y - 7, 14, 3);
      ctx.fillStyle = C.text; ctx.fillText(it.label, lx + 19, y - 3);
      lx += 19 + ctx.measureText(it.label).width + 16;
    });
  }
  function hline(ctx, plot, y, value, color, label) {
    if (!isFinite(value)) return;
    const yy = y(value);
    if (yy < plot.y - 2 || yy > plot.y + plot.h + 2) return;
    ctx.strokeStyle = color; ctx.setLineDash([5, 4]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(plot.x, yy); ctx.lineTo(plot.x + plot.w, yy); ctx.stroke();
    ctx.setLineDash([]);
    if (label) {
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      const tw = ctx.measureText(label).width + 10;
      ctx.fillStyle = color; ctx.fillRect(plot.x + plot.w - tw, yy - 8, tw, 16);
      ctx.fillStyle = "#0a101c"; ctx.fillText(label, plot.x + plot.w - tw + 5, yy + 3.5);
    }
  }

  /* Candlestick chart with optional volume subplot, overlays (right-aligned),
     horizontal levels, volume-profile side panel and crosshair tooltip. */
  function drawCandles(cv, klines, opts) {
    opts = opts || {};
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height);
      const data = klines.slice(-(opts.window || 110));
      if (!data.length) return;
      const profileW = opts.profile ? Math.min(150, w * 0.22) : 0;
      const plot = { x: 6, y: 22, w: w - 74 - profileW, h: h - 22 - 24 };
      const volH = opts.volume === false ? 0 : Math.round(plot.h * 0.16);
      const pricePlot = { ...plot, h: plot.h - (volH ? volH + 8 : 0) };
      const overlays = (opts.overlays || []).map(o => ({ ...o, data: alignToWindow(o.data, data.length) }));
      const vals = data.flatMap(c => [c.high, c.low])
        .concat(overlays.flatMap(o => o.data)).concat((opts.hlines || []).map(l => l.value));
      const [min, max] = domain(vals, { pad: 0.06 });
      const ticks = niceTicks(min, max, 6);
      const y = linearScale(ticks[0], ticks[ticks.length - 1], pricePlot.y + pricePlot.h, pricePlot.y);
      axes(ctx, pricePlot, ticks, y, fmtPrice, data.map(c => c.time));
      /* volume subplot */
      if (volH) {
        const maxV = Math.max.apply(null, data.map(c => c.volume).concat([0])) || 1;
        const slot = pricePlot.w / data.length;
        data.forEach((c, i) => {
          const bh = Math.max(1, c.volume / maxV * volH);
          ctx.fillStyle = c.close >= c.open ? "rgba(22,199,132,.45)" : "rgba(234,57,67,.45)";
          ctx.fillRect(pricePlot.x + slot * i + slot * 0.16, plot.y + plot.h - bh, Math.max(1, slot * 0.68), bh);
        });
        ctx.fillStyle = C.axis; ctx.font = FONT;
        ctx.fillText("Vol " + fmtCompact(maxV), pricePlot.x + pricePlot.w + 7, plot.y + plot.h - volH + 8);
      }
      /* volume profile side panel, same price scale */
      if (opts.profile) {
        const px = pricePlot.x + pricePlot.w + 4;
        const bars = profileLayout(opts.profile.bins, pricePlot, y, profileW - 8);
        bars.forEach((b, i) => {
          const bin = opts.profile.bins[i];
          const inValue = bin.price <= opts.profile.vah && bin.price >= opts.profile.val;
          ctx.fillStyle = Math.abs(bin.price - opts.profile.poc) < 1e-9 ? C.amber
            : inValue ? "rgba(34,211,238,.55)" : "rgba(100,130,170,.35)";
          ctx.fillRect(px, b.yTop, Math.max(1, b.w), Math.max(1, b.height - 0.5));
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
      const slot = pricePlot.w / data.length;
      overlays.forEach(o => {
        ctx.strokeStyle = o.color; ctx.lineWidth = o.width || 1.6; ctx.beginPath();
        let started = false;
        o.data.forEach((v, i) => {
          if (!isFinite(v)) { started = false; return; }
          const x = pricePlot.x + slot * (i + 0.5), yy = y(v);
          started ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); started = true;
        });
        ctx.stroke();
      });
      ctx.lineWidth = 1;
      (opts.hlines || []).forEach(l => hline(ctx, pricePlot, y, l.value, l.color || C.amber, l.label));
      if (opts.lastPrice !== false) {
        const last = data[data.length - 1];
        hline(ctx, pricePlot, y, last.close, last.close >= last.open ? C.up : C.down, fmtPrice(last.close));
      }
      legend(ctx, overlays.concat(opts.profile ? [{ label: "Volume profile", color: C.accent }] : []), plot.x + 2, 14);
      if (hover >= 0 && data[hover]) {
        const cx = pricePlot.x + slot * (hover + 0.5);
        ctx.strokeStyle = C.cross; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(cx, pricePlot.y); ctx.lineTo(cx, plot.y + plot.h); ctx.stroke();
        ctx.setLineDash([]);
      }
      return { data, plot: pricePlot, overlays };
    };
    let state = draw(-1);
    onResize(cv, () => { state = draw(-1); });
    attachHover(cv, (x) => {
      if (x < 0 || !state) { draw(-1); return null; }
      const i = nearestIndex(x, state.plot, state.data.length);
      state = draw(i);
      const c = state.data[i];
      const chg = (c.close / c.open - 1) * 100;
      const ov = state.overlays.filter(o => isFinite(o.data[i]))
        .map(o => `<br><span style="color:${o.color}">●</span> ${o.label || ""} ${fmtPrice(o.data[i])}`).join("");
      return `<b>${fmtTime(c.time, 36e5)}</b> <span class="${chg >= 0 ? "pos" : "neg"}">${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%</span>` +
        `<br>O ${fmtPrice(c.open)} · H ${fmtPrice(c.high)}<br>L ${fmtPrice(c.low)} · C ${fmtPrice(c.close)}` +
        `<br>Vol ${fmtCompact(c.volume)}${ov}`;
    });
  }

  /* Multi-series line chart: nice ticks, optional zero line, time axis,
     crosshair + tooltip. Series are right-aligned to the longest one. */
  function drawLines(cv, series, opts) {
    opts = opts || {};
    const n = Math.max.apply(null, series.map(s => s.data.length).concat([0]));
    const aligned = series.map(s => ({ ...s, data: alignToWindow(s.data, n) }));
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height);
      const plot = { x: 6, y: 22, w: w - 80, h: h - 22 - 24 };
      const vals = aligned.flatMap(s => s.data);
      const include = (opts.hlines || []).map(l => l.value);
      const [min, max] = domain(vals, { include, zero: opts.zero, min: opts.min, max: opts.max });
      const ticks = niceTicks(min, max, 6);
      const y = linearScale(ticks[0], ticks[ticks.length - 1], plot.y + plot.h, plot.y);
      const x = i => plot.x + (n <= 1 ? plot.w / 2 : plot.w * i / (n - 1));
      axes(ctx, plot, ticks, y, opts.yFmt || fmtCompact, opts.times || null);
      if (ticks[0] < 0 && ticks[ticks.length - 1] > 0) {
        ctx.strokeStyle = "rgba(226,232,240,.35)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(plot.x, y(0)); ctx.lineTo(plot.x + plot.w, y(0)); ctx.stroke();
      }
      (opts.hlines || []).forEach(l => hline(ctx, plot, y, l.value, l.color || C.amber, l.label));
      aligned.forEach((s, si) => {
        if (opts.fillFirst && si === 0) {
          ctx.beginPath(); let started = false, lastX = plot.x;
          s.data.forEach((v, i) => { if (!isFinite(v)) return;
            started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; lastX = x(i); });
          ctx.lineTo(lastX, y(Math.max(ticks[0], Math.min(0, ticks[ticks.length - 1]))));
          ctx.lineTo(plot.x, y(Math.max(ticks[0], Math.min(0, ticks[ticks.length - 1]))));
          ctx.closePath(); ctx.fillStyle = s.fill || "rgba(34,211,238,.12)"; ctx.fill();
        }
        ctx.strokeStyle = s.color; ctx.lineWidth = s.width || 1.7; ctx.beginPath();
        let started = false;
        s.data.forEach((v, i) => { if (!isFinite(v)) { started = false; return; }
          started ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v)); started = true; });
        ctx.stroke();
        if (s.dots) { /* cross dots supplied as {i, up} */
          s.dots.forEach(d => { const v = s.data[d.i]; if (!isFinite(v)) return;
            ctx.fillStyle = d.up ? C.up : C.down;
            ctx.beginPath(); ctx.arc(x(d.i), y(v) + (d.up ? 9 : -9), 3.2, 0, 7); ctx.fill(); });
        }
      });
      ctx.lineWidth = 1;
      legend(ctx, aligned, plot.x + 2, 14);
      if (hover >= 0) {
        ctx.strokeStyle = C.cross; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.moveTo(x(hover), plot.y); ctx.lineTo(x(hover), plot.y + plot.h); ctx.stroke();
        ctx.setLineDash([]);
        aligned.forEach(s => { if (isFinite(s.data[hover])) {
          ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(x(hover), y(s.data[hover]), 3.4, 0, 7); ctx.fill(); } });
      }
      return { plot, x };
    };
    let state = draw(-1);
    onResize(cv, () => { state = draw(-1); });
    attachHover(cv, (px) => {
      if (px < 0 || !state || n === 0) { draw(-1); return null; }
      const i = Math.max(0, Math.min(n - 1, Math.round((px - state.plot.x) / state.plot.w * (n - 1))));
      state = draw(i);
      const when = opts.times && opts.times[i] ? `<b>${fmtTime(opts.times[i], 864e5)}</b><br>` : "";
      return when + aligned.filter(s => isFinite(s.data[i]))
        .map(s => `<span style="color:${s.color}">●</span> ${s.label || ""} <b>${(opts.yFmt || fmtCompact)(s.data[i])}</b>`).join("<br>");
    });
  }

  /* Order-book depth: resting-size bars per level (bids left, asks right,
     price increasing left→right), cumulative-size curves, price + size axes. */
  function drawDepth(cv, bids, asks, opts) {
    opts = opts || {};
    const levels = opts.levels || 28;
    const b = bids.slice(0, levels), a = asks.slice(0, levels);
    const rows = b.slice().reverse().map(([p, q]) => ({ p, q, side: "bid" }))
      .concat(a.map(([p, q]) => ({ p, q, side: "ask" })));
    const draw = hover => {
      const { ctx, w, h } = setup(cv, opts.height);
      const plot = { x: 52, y: 20, w: w - 52 - 14, h: h - 20 - 26 };
      if (!rows.length) return { plot };
      const maxQ = Math.max.apply(null, rows.map(r => r.q).concat([0])) || 1;
      const yTicks = niceTicks(0, maxQ, 4);
      const y = linearScale(0, yTicks[yTicks.length - 1], plot.y + plot.h, plot.y);
      ctx.font = FONT;
      yTicks.forEach(v => {
        const yy = Math.round(y(v)) + 0.5;
        ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(plot.x, yy); ctx.lineTo(plot.x + plot.w, yy); ctx.stroke();
        ctx.fillStyle = C.axis; ctx.textAlign = "right"; ctx.fillText(fmtCompact(v), plot.x - 7, yy + 3.5);
      });
      ctx.textAlign = "left";
      const slot = plot.w / rows.length, midX = plot.x + slot * b.length;
      rows.forEach((r, i) => {
        const bh = Math.max(2, plot.h * r.q / yTicks[yTicks.length - 1]);
        const grad = ctx.createLinearGradient(0, plot.y + plot.h - bh, 0, plot.y + plot.h);
        if (r.side === "bid") { grad.addColorStop(0, "rgba(22,199,132,.95)"); grad.addColorStop(1, "rgba(22,199,132,.35)"); }
        else { grad.addColorStop(0, "rgba(234,57,67,.95)"); grad.addColorStop(1, "rgba(234,57,67,.35)"); }
        ctx.fillStyle = i === hover ? (r.side === "bid" ? "#2ee6a8" : "#ff6b74") : grad;
        ctx.fillRect(plot.x + slot * i + 0.5, plot.y + plot.h - bh, Math.max(1, slot - 1.5), bh);
      });
      /* cumulative curves (scaled to plot height, drawn over the bars) */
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
      /* mid divider + labels */
      ctx.strokeStyle = "rgba(226,232,240,.5)"; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(midX, plot.y); ctx.lineTo(midX, plot.y + plot.h); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = "600 11px Inter, system-ui, sans-serif";
      ctx.fillStyle = C.up; ctx.fillText("BIDS", plot.x + 2, 14);
      ctx.fillStyle = C.down; ctx.textAlign = "right"; ctx.fillText("ASKS", plot.x + plot.w - 2, 14);
      ctx.textAlign = "left"; ctx.font = FONT; ctx.fillStyle = C.axis;
      const pTicks = [rows[0], rows[Math.floor(rows.length / 4)], rows[b.length - 1], rows[b.length], rows[Math.floor(rows.length * 3 / 4)], rows[rows.length - 1]]
        .filter(Boolean);
      pTicks.forEach((r, i) => {
        const idx = rows.indexOf(r), x = plot.x + slot * (idx + 0.5);
        ctx.textAlign = i === 0 ? "left" : i === pTicks.length - 1 ? "right" : "center";
        ctx.fillText(fmtPrice(r.p), x, plot.y + plot.h + 17);
      });
      ctx.textAlign = "left";
      return { plot };
    };
    let state = draw(-1);
    onResize(cv, () => { state = draw(-1); });
    attachHover(cv, (x) => {
      if (x < 0 || !state) { draw(-1); return null; }
      const i = nearestIndex(x, state.plot, rows.length);
      state = draw(i);
      const r = rows[i];
      return `<b>${fmtPrice(r.p)}</b><br>${r.side === "bid" ? "Bid" : "Ask"} size <b>${fmtCompact(r.q)}</b><br>Value $${fmtCompact(r.p * r.q)}`;
    });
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

  return Object.assign({}, pure, { setup, onResize, drawCandles, drawLines, drawDepth, sparkline, COLORS: C });
});
