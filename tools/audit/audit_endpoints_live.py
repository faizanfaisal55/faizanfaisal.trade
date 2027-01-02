#!/usr/bin/env python3
"""FFT audit Track A: live HTTP probe of every Binance/Bybit/OKX endpoint
shape that assets/api.js and assets/exchanges.js actually call (BTCUSDT /
BTC-USDT[-SWAP] examples). Records actual HTTP status + venue code fields.
No data-api mirrors are tested: the code does not use any.
Prints JSON to stdout."""
import json
import urllib.error
import urllib.request
from datetime import datetime, timezone

URLS = [
    # Binance spot (api.binance.com/api/v3) — api.js SPOT, exchanges.js
    ("binance_spot_klines", "https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=5"),
    ("binance_spot_ticker24", "https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT"),
    ("binance_spot_depth", "https://api.binance.com/api/v3/depth?symbol=BTCUSDT&limit=5"),
    ("binance_spot_aggTrades", "https://api.binance.com/api/v3/aggTrades?symbol=BTCUSDT&limit=5"),
    # Binance futures (fapi.binance.com/fapi/v1) — api.js FUT
    ("binance_fut_klines", "https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1h&limit=5"),
    ("binance_fut_ticker24", "https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=BTCUSDT"),
    ("binance_fut_depth", "https://fapi.binance.com/fapi/v1/depth?symbol=BTCUSDT&limit=5"),
    ("binance_fut_aggTrades", "https://fapi.binance.com/fapi/v1/aggTrades?symbol=BTCUSDT&limit=5"),
    ("binance_fut_premiumIndex", "https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT"),
    ("binance_fut_openInterest", "https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT"),
    # Bybit v5
    ("bybit_linear_kline", "https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=60&limit=5"),
    ("bybit_spot_kline", "https://api.bybit.com/v5/market/kline?category=spot&symbol=BTCUSDT&interval=60&limit=5"),
    ("bybit_linear_tickers", "https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT"),
    ("bybit_spot_tickers", "https://api.bybit.com/v5/market/tickers?category=spot&symbol=BTCUSDT"),
    ("bybit_linear_orderbook", "https://api.bybit.com/v5/market/orderbook?category=linear&symbol=BTCUSDT&limit=5"),
    ("bybit_spot_orderbook", "https://api.bybit.com/v5/market/orderbook?category=spot&symbol=BTCUSDT&limit=5"),
    ("bybit_linear_recent_trade", "https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=BTCUSDT&limit=5"),
    ("bybit_instruments_linear", "https://api.bybit.com/v5/market/instruments-info?category=linear&limit=5"),
    # OKX v5
    ("okx_swap_candles", "https://www.okx.com/api/v5/market/candles?instId=BTC-USDT-SWAP&bar=1H&limit=5"),
    ("okx_spot_candles", "https://www.okx.com/api/v5/market/candles?instId=BTC-USDT&bar=1H&limit=5"),
    ("okx_swap_history_candles", "https://www.okx.com/api/v5/market/history-candles?instId=BTC-USDT-SWAP&bar=1H&limit=5"),
    ("okx_swap_ticker", "https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT-SWAP"),
    ("okx_spot_ticker", "https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT"),
    ("okx_tickers_swap", "https://www.okx.com/api/v5/market/tickers?instType=SWAP"),
    ("okx_tickers_spot", "https://www.okx.com/api/v5/market/tickers?instType=SPOT"),
    ("okx_swap_books", "https://www.okx.com/api/v5/market/books?instId=BTC-USDT-SWAP&sz=5"),
    ("okx_spot_books", "https://www.okx.com/api/v5/market/books?instId=BTC-USDT&sz=5"),
    ("okx_swap_history_trades", "https://www.okx.com/api/v5/market/history-trades?instId=BTC-USDT-SWAP&limit=5"),
    ("okx_spot_history_trades", "https://www.okx.com/api/v5/market/history-trades?instId=BTC-USDT&limit=5"),
    ("okx_funding_rate", "https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP"),
    ("okx_open_interest", "https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP"),
    ("okx_mark_price", "https://www.okx.com/api/v5/public/mark-price?instType=SWAP"),
    ("okx_instruments_swap_btc", "https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=BTC-USDT-SWAP"),
    ("okx_instruments_spot", "https://www.okx.com/api/v5/public/instruments?instType=SPOT"),
]


def probe(name, url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 FFT-audit"})
    rec = {"name": name, "url": url}
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            rec["http"] = r.status
            body = r.read()
    except urllib.error.HTTPError as e:
        rec["http"] = e.code
        body = e.read()
    except Exception as e:  # DNS/timeout/etc.
        rec["http"] = None
        rec["error"] = f"{type(e).__name__}: {e}"
        return rec
    rec["bytes"] = len(body)
    try:
        d = json.loads(body)
    except Exception:
        rec["body_snippet"] = body[:200].decode("utf-8", "replace").replace("\n", " ")
        return rec
    if isinstance(d, dict):
        for key in ("code", "retCode", "msg", "retMsg"):
            if key in d:
                rec[key] = d[key]
        data = d.get("data")
        if isinstance(data, list):
            rec["data_len"] = len(data)
            if data and isinstance(data[0], dict):
                rec["data0_keys"] = sorted(data[0].keys())
            elif data:
                rec["data0"] = data[0]
        result = d.get("result")
        if isinstance(result, dict) and isinstance(result.get("list"), list):
            rec["result_list_len"] = len(result["list"])
    elif isinstance(d, list):
        rec["list_len"] = len(d)
        if d:
            rec["item0"] = d[0]
    return rec


def main():
    print(json.dumps({
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "probes": [probe(n, u) for n, u in URLS],
    }, indent=1))


if __name__ == "__main__":
    main()
