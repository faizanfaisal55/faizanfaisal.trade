#!/usr/bin/env python3
"""FFT accuracy audit Track A, part 1: indicator math verification.

Independent Python reference implementations written from published formulas:
  - EMA: TradingView seeding (SMA of first `period` values at index period-1,
    k = 2/(period+1)); leading nulls skipped, a mid-series null resets seeding.
  - RSI: Wilder (SMA seed of first `period` gains/losses, then
    avg = (avg*(period-1) + current)/period).
  - ATR: Wilder RMA of true range, first-bar TR = high-low.
  - Anchored VWAP: sum(typical_price * volume)/sum(volume),
    typical price = (high+low+close)/3; bands = volume-weighted stdev.
  - CVD klines: delta = 2*takerBuy - volume (x close for USD variant).
  - CVD trades: signed by taker side (isBuyerMaker => aggressive sell).
  - Cipher B (VuManChu): ap=HLC3, esa=EMA(ap,9), d=EMA(|ap-esa|,9),
    ci=(ap-esa)/(0.015*d), wt1=EMA(ci,12), wt2=SMA(wt1,3);
    money flow = SMA((close-open)/(high-low)*150, 60) - 2.5;
    buy dot = wt1 crosses above wt2 with wt2 <= -53,
    sell dot = wt1 crosses below wt2 with wt2 >= +53.

Identical inputs are fed to assets/indicators.js via tools/audit/js_eval.js
(node). Datasets: deterministic seeded synthetic series + live OKX
BTC-USDT-SWAP candles/trades fetched from the public REST API.

Usage: python3 tools/audit/audit_indicators.py [--no-live]
Prints a JSON report to stdout.
"""
import json
import math
import random
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent

# --------------------------------------------------------------------------
# Independent reference implementations
# --------------------------------------------------------------------------

def ema(values, period):
    out = [None] * len(values)
    if period == 1:
        return [float(v) if v is not None else None for v in values]
    k = 2.0 / (period + 1)
    seed = []
    prev = None
    for i, v in enumerate(values):
        if v is None or (isinstance(v, float) and not math.isfinite(v)):
            seed, prev = [], None
            continue
        v = float(v)
        if prev is None:
            seed.append(v)
            if len(seed) == period:
                prev = sum(seed) / period
                out[i] = prev
        else:
            prev = v * k + prev * (1 - k)
            out[i] = prev
    return out


def sma(values, period):
    out = [None] * len(values)
    window = []
    for i, v in enumerate(values):
        if v is None:
            window = []
            continue
        window.append(float(v))
        if len(window) > period:
            window.pop(0)
        if len(window) == period:
            out[i] = sum(window) / period
    return out


def rma(values, period):
    out = [None] * len(values)
    seed, prev = [], None
    for i, v in enumerate(values):
        if v is None:
            seed, prev = [], None
            continue
        v = float(v)
        if prev is None:
            seed.append(v)
            if len(seed) == period:
                prev = sum(seed) / period
                out[i] = prev
        else:
            prev = (v + prev * (period - 1)) / period
            out[i] = prev
    return out


def rsi(closes, period=14):
    out = [None] * len(closes)
    if len(closes) < period + 1:
        return out
    gains, losses = [], []
    for i in range(1, period + 1):
        d = closes[i] - closes[i - 1]
        gains.append(max(d, 0.0))
        losses.append(max(-d, 0.0))
    avg_gain = sum(gains) / period
    avg_loss = sum(losses) / period

    def to_rsi(g, l):
        if l == 0:
            return 50.0 if g == 0 else 100.0
        if g == 0:
            return 0.0
        return 100.0 - 100.0 / (1.0 + g / l)

    out[period] = to_rsi(avg_gain, avg_loss)
    for i in range(period + 1, len(closes)):
        d = closes[i] - closes[i - 1]
        avg_gain = (avg_gain * (period - 1) + max(d, 0.0)) / period
        avg_loss = (avg_loss * (period - 1) + max(-d, 0.0)) / period
        out[i] = to_rsi(avg_gain, avg_loss)
    return out


def atr(klines, period=14):
    trs = []
    for i, c in enumerate(klines):
        h, l = float(c["high"]), float(c["low"])
        if i == 0:
            trs.append(h - l)
        else:
            pc = float(klines[i - 1]["close"])
            trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    return rma(trs, period)


def anchored_vwap(klines, anchor=0):
    out = [None] * len(klines)
    upper1 = [None] * len(klines)
    lower1 = [None] * len(klines)
    upper2 = [None] * len(klines)
    lower2 = [None] * len(klines)
    pv = pv2 = vol = 0.0
    for i, c in enumerate(klines):
        if i < anchor:
            continue
        tp = (float(c["high"]) + float(c["low"]) + float(c["close"])) / 3.0
        v = float(c["volume"] or 0)
        pv += tp * v
        pv2 += tp * tp * v
        vol += v
        if vol > 0:
            mean = pv / vol
            sd = math.sqrt(max(0.0, pv2 / vol - mean * mean))
            out[i] = mean
            upper1[i], lower1[i] = mean + sd, mean - sd
            upper2[i], lower2[i] = mean + 2 * sd, mean - 2 * sd
    return out, {"1": (upper1, lower1), "2": (upper2, lower2)}


def cvd_from_klines(klines, usd=False):
    points, cvd, complete = [], 0.0, True
    for c in klines:
        tb = c.get("takerBuy")
        if tb is None:
            complete = False
            points.append({"time": c["time"], "delta": None, "cvd": None})
            continue
        delta = 2.0 * float(tb) - float(c["volume"])
        if usd:
            delta *= float(c["close"])
        cvd += delta
        points.append({"time": c["time"], "delta": delta, "cvd": cvd})
    return {"points": points, "cvd": cvd if complete else None, "complete": complete}


def cvd_from_trades(trades, usd=True):
    points, cvd, buy, sell = [], 0.0, 0.0, 0.0
    for t in sorted(trades, key=lambda x: x["time"]):
        v = float(t["price"]) * float(t["qty"]) if usd else float(t["qty"])
        delta = -v if t["isBuyerMaker"] else v
        if t["isBuyerMaker"]:
            sell += v
        else:
            buy += v
        cvd += delta
        points.append({"time": t["time"], "price": float(t["price"]),
                       "delta": delta, "cvd": cvd})
    return {"points": points, "cvd": cvd, "buyVolume": buy,
            "sellVolume": sell, "delta": buy - sell}


def cipher_b(klines, n1=9, n2=12, signal=3, ob=53.0, os_=-53.0):
    ap = [(float(c["high"]) + float(c["low"]) + float(c["close"])) / 3.0
          for c in klines]
    esa = ema(ap, n1)
    diff = [None if esa[i] is None else abs(ap[i] - esa[i])
            for i in range(len(ap))]
    d = ema(diff, n1)
    ci = []
    for i in range(len(ap)):
        if esa[i] is None or d[i] is None:
            ci.append(None)
        elif d[i] == 0:
            ci.append(0.0)
        else:
            ci.append((ap[i] - esa[i]) / (0.015 * d[i]))
    wt1 = ema(ci, n2)
    wt2 = sma(wt1, signal)
    mf_raw = []
    for c in klines:
        rng = float(c["high"]) - float(c["low"])
        mf_raw.append(((float(c["close"]) - float(c["open"])) / rng) * 150.0
                      if rng > 0 else 0.0)
    money_flow = [None if v is None else v - 2.5 for v in sma(mf_raw, 60)]
    dots = [None] * len(klines)
    crosses = []
    for i in range(1, len(klines)):
        if None in (wt1[i], wt2[i], wt1[i - 1], wt2[i - 1]):
            continue
        if wt1[i - 1] <= wt2[i - 1] and wt1[i] > wt2[i]:
            zone = "oversold" if wt2[i] <= os_ else \
                   "overbought" if wt2[i] >= ob else "neutral"
            crosses.append({"index": i, "type": "buy", "wt1": wt1[i],
                            "wt2": wt2[i], "zone": zone})
            if wt2[i] <= os_:
                dots[i] = "buy"
        elif wt1[i - 1] >= wt2[i - 1] and wt1[i] < wt2[i]:
            zone = "overbought" if wt2[i] >= ob else \
                   "oversold" if wt2[i] <= os_ else "neutral"
            crosses.append({"index": i, "type": "sell", "wt1": wt1[i],
                            "wt2": wt2[i], "zone": zone})
            if wt2[i] >= ob:
                dots[i] = "sell"
    hist = [None if wt1[i] is None or wt2[i] is None else wt1[i] - wt2[i]
            for i in range(len(klines))]
    return {"wt1": wt1, "wt2": wt2, "moneyFlow": money_flow,
            "dots": dots, "crosses": crosses, "histogram": hist}


# --------------------------------------------------------------------------
# Comparison helpers
# --------------------------------------------------------------------------

def diff_series(ref, js):
    """Max abs/rel diff over aligned series; null patterns must match."""
    assert len(ref) == len(js), (len(ref), len(js))
    max_abs, max_rel, null_mismatch, compared = 0.0, 0.0, 0, 0
    first_nonnull = None
    for i, (a, b) in enumerate(zip(ref, js)):
        if (a is None) != (b is None):
            null_mismatch += 1
            continue
        if a is None:
            continue
        if first_nonnull is None:
            first_nonnull = i
        compared += 1
        d = abs(a - b)
        max_abs = max(max_abs, d)
        max_rel = max(max_rel, d / abs(a) if a != 0 else d)
    last = next((v for v in reversed(ref) if v is not None), None)
    last_js = next((v for v in reversed(js) if v is not None), None)
    return {"compared": compared, "null_mismatch": null_mismatch,
            "first_nonnull_index": first_nonnull,
            "max_abs_diff": max_abs, "max_rel_diff": max_rel,
            "ref_last": last, "js_last": last_js}


def run_js(klines, trades, anchor=0):
    payload = json.dumps({"klines": klines, "trades": trades, "anchor": anchor})
    proc = subprocess.run(["node", str(HERE / "js_eval.js")],
                          input=payload, capture_output=True, text=True,
                          timeout=120)
    if proc.returncode != 0:
        raise RuntimeError("js_eval failed: " + proc.stderr[:2000])
    return json.loads(proc.stdout)


def compare_dataset(name, klines, trades, anchor=0):
    closes = [float(c["close"]) for c in klines]
    js = run_js(klines, trades, anchor)
    vwap, bands = anchored_vwap(klines, anchor)
    cb = cipher_b(klines)
    ref = {
        "ema9": ema(closes, 9),
        "ema20": ema(closes, 20),
        "ema200": ema(closes, 200),
        "rsi14": rsi(closes, 14),
        "atr14": atr(klines, 14),
        "vwap": vwap,
        "vwap_band1_upper": bands["1"][0],
        "vwap_band1_lower": bands["1"][1],
        "vwap_band2_upper": bands["2"][0],
        "vwap_band2_lower": bands["2"][1],
        "cipher_wt1": cb["wt1"],
        "cipher_wt2": cb["wt2"],
        "cipher_money_flow": cb["moneyFlow"],
        "cipher_histogram": cb["histogram"],
    }
    js_series = {
        "ema9": js["ema9"], "ema20": js["ema20"], "ema200": js["ema200"],
        "rsi14": js["rsi14"], "atr14": js["atr14"], "vwap": js["vwap"],
        "vwap_band1_upper": js["vwapBands"]["bands"]["1"]["upper"],
        "vwap_band1_lower": js["vwapBands"]["bands"]["1"]["lower"],
        "vwap_band2_upper": js["vwapBands"]["bands"]["2"]["upper"],
        "vwap_band2_lower": js["vwapBands"]["bands"]["2"]["lower"],
        "cipher_wt1": js["cipher"]["wt1"], "cipher_wt2": js["cipher"]["wt2"],
        "cipher_money_flow": js["cipher"]["moneyFlow"],
        "cipher_histogram": js["cipher"]["histogram"],
    }
    series = {k: diff_series(ref[k], js_series[k]) for k in ref}

    def cvd_summary(ref_cvd, js_cvd):
        return {
            "ref_cvd": ref_cvd["cvd"], "js_cvd": js_cvd["cvd"],
            "ref_complete": ref_cvd.get("complete"),
            "js_complete": js_cvd.get("complete"),
            "points": diff_series(
                [p["cvd"] for p in ref_cvd["points"]],
                [p["cvd"] for p in js_cvd["points"]]),
            "deltas": diff_series(
                [p["delta"] for p in ref_cvd["points"]],
                [p["delta"] for p in js_cvd["points"]]),
        }

    dots_ref = [(i, d) for i, d in enumerate(cb["dots"]) if d]
    dots_js = [(i, d) for i, d in enumerate(js["cipher"]["dots"]) if d]
    return {
        "dataset": name, "n_klines": len(klines), "n_trades": len(trades),
        "anchor": anchor,
        "first_time": klines[0]["time"] if klines else None,
        "last_time": klines[-1]["time"] if klines else None,
        "series": series,
        "cvd_klines_qty": cvd_summary(cvd_from_klines(klines, False),
                                      js["cvdKlinesQty"]),
        "cvd_klines_usd": cvd_summary(cvd_from_klines(klines, True),
                                      js["cvdKlinesUsd"]),
        "cvd_trades_usd": cvd_summary(cvd_from_trades(trades, True),
                                      js["cvdTradesUsd"]),
        "cvd_trades_qty": cvd_summary(cvd_from_trades(trades, False),
                                      js["cvdTradesQty"]),
        "cipher_dots_ref": dots_ref, "cipher_dots_js": dots_js,
        "cipher_dots_match": dots_ref == dots_js,
        "cipher_crosses_ref": len(cb["crosses"]),
        "cipher_crosses_js": len(js["cipher"]["crosses"]),
    }


# --------------------------------------------------------------------------
# Datasets
# --------------------------------------------------------------------------

def synth_random_walk(seed=42, n=400, start=100.0):
    rng = random.Random(seed)
    klines, price = [], start
    t0 = 1700000000000
    for i in range(n):
        o = price
        drift = rng.gauss(0, 1.2)
        c = max(1.0, o + drift)
        h = max(o, c) + abs(rng.gauss(0, 0.5))
        l = min(o, c) - abs(rng.gauss(0, 0.5))
        vol = 100 + rng.random() * 900
        klines.append({"time": t0 + i * 3600000, "open": o, "high": h,
                       "low": l, "close": c, "volume": vol,
                       "takerBuy": vol * (0.2 + rng.random() * 0.6)})
        price = c
    return klines


def synth_trend_cycle(seed=7, n=600):
    """Strong sine + trend so WaveTrend swings beyond +/-53 and dots fire."""
    rng = random.Random(seed)
    klines = []
    t0 = 1700000000000
    prev = 100.0
    for i in range(n):
        c = 100 + 25 * math.sin(i / 18.0) + i * 0.02 + rng.gauss(0, 0.35)
        o = prev
        h = max(o, c) + abs(rng.gauss(0, 0.3))
        l = min(o, c) - abs(rng.gauss(0, 0.3))
        vol = 500 + rng.random() * 500
        klines.append({"time": t0 + i * 3600000, "open": o, "high": h,
                       "low": l, "close": c, "volume": vol,
                       "takerBuy": vol * (0.65 if c > o else 0.35)})
        prev = c
    return klines


def synth_flat(n=100):
    return [{"time": 1700000000000 + i * 3600000, "open": 50.0, "high": 50.0,
             "low": 50.0, "close": 50.0, "volume": 10.0, "takerBuy": 5.0}
            for i in range(n)]


def synth_monotonic(n=100, up=True):
    klines, prev = [], 100.0
    for i in range(n):
        c = prev + (1.0 if up else -1.0)
        o = prev
        klines.append({"time": 1700000000000 + i * 3600000, "open": o,
                       "high": max(o, c), "low": min(o, c), "close": c,
                       "volume": 100.0,
                       "takerBuy": 80.0 if up else 20.0})
        prev = c
    return klines


def synth_trades(seed=99, n=500, base=100.0):
    rng = random.Random(seed)
    trades, price = [], base
    for i in range(n):
        price = max(1.0, price + rng.gauss(0, 0.2))
        trades.append({"time": 1700000000000 + i * 1000, "price": price,
                       "qty": round(rng.random() * 2, 6),
                       "isBuyerMaker": rng.random() < 0.5})
    return trades


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "FFT-audit"})
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status, json.load(r)


def live_okx(bar="1H", limit=300):
    url = ("https://www.okx.com/api/v5/market/candles"
           f"?instId=BTC-USDT-SWAP&bar={bar}&limit={limit}")
    status, d = fetch_json(url)
    rows = list(reversed(d["data"]))  # OKX newest first
    klines, dropped = [], 0
    for k in rows:
        if k[8] != "1":  # unconfirmed/forming candle: drop for closed reads
            dropped += 1
            continue
        klines.append({"time": int(k[0]), "open": float(k[1]),
                       "high": float(k[2]), "low": float(k[3]),
                       "close": float(k[4]),
                       # swap: k[6] volCcy = base qty (BTC), k[5] contracts
                       "volume": float(k[6]), "quoteVolume": float(k[7]),
                       "takerBuy": None})
    turl = ("https://www.okx.com/api/v5/market/history-trades"
            "?instId=BTC-USDT-SWAP&limit=100")
    tstatus, td = fetch_json(turl)
    trades = [{"time": int(t["ts"]), "price": float(t["px"]),
               # NOTE: raw contract size, exactly as api.js passes it on
               "qty": float(t["sz"]),
               "isBuyerMaker": t["side"].lower() == "sell"}
              for t in td["data"]]
    meta = {"candles_url": url, "candles_http": status,
            "candles_code": d.get("code"), "dropped_unconfirmed": dropped,
            "trades_url": turl, "trades_http": tstatus,
            "trades_code": td.get("code"),
            "fetched_at_utc": datetime.now(timezone.utc).isoformat()}
    return klines, trades, meta


def main():
    results = []
    trades = synth_trades()
    results.append(compare_dataset("synth_random_walk_seed42",
                                   synth_random_walk(), trades, anchor=50))
    results.append(compare_dataset("synth_trend_cycle_seed7",
                                   synth_trend_cycle(), trades, anchor=100))
    results.append(compare_dataset("synth_flat", synth_flat(), []))
    results.append(compare_dataset("synth_monotonic_up",
                                   synth_monotonic(up=True), []))
    results.append(compare_dataset("synth_monotonic_down",
                                   synth_monotonic(up=False), []))
    live_meta = None
    if "--no-live" not in sys.argv:
        for bar in ("1H", "15m"):
            klines, ltrades, live_meta = live_okx(bar)
            res = compare_dataset(f"live_okx_BTC-USDT-SWAP_{bar}",
                                  klines, ltrades, anchor=0)
            res["live_meta"] = live_meta
            res["first_candle_utc"] = datetime.fromtimestamp(
                klines[0]["time"] / 1000, timezone.utc).isoformat()
            res["last_candle_utc"] = datetime.fromtimestamp(
                klines[-1]["time"] / 1000, timezone.utc).isoformat()
            res["last_close"] = klines[-1]["close"]
            results.append(res)
    print(json.dumps({"generated_at_utc":
                      datetime.now(timezone.utc).isoformat(),
                      "results": results}, indent=1))


if __name__ == "__main__":
    main()
