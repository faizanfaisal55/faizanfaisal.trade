/* Faizan Faisal Trades — multi-exchange data helpers (original code).
   Public REST/WebSocket endpoints only; no API keys anywhere.
   Every function is failure-tolerant: geo-blocks, CORS refusals, timeouts
   and malformed payloads are reported per venue (or as an empty result /
   status callback) instead of being thrown at the caller.
   Note: Coinbase level=2 returns the full aggregated book, so that one
   response can be large (~1 MB for BTC-USD); only the top levels are kept. */
(function (global) {
  "use strict";

  var TIMEOUT_MS = 7000;
  var LEVELS = 50;

  /* ---------- small helpers ---------- */

  function enc(value) { return encodeURIComponent(value); }

  function clean(value) {
    var n = Number(value);
    return isFinite(n) ? Number(n.toPrecision(12)) : n;
  }

  function shortError(err) {
    var msg = err && err.message ? String(err.message) : String(err || "unknown error");
    msg = msg.replace(/\s+/g, " ").trim();
    return msg.length > 120 ? msg.slice(0, 117) + "..." : msg;
  }

  /* "BTCUSDT" -> { symbol:"BTCUSDT", base:"BTC", quote:"USDT" }.
     A bare base like "BTC" is treated as BTCUSDT. */
  function parseSymbol(symbol) {
    var raw = String(symbol || "BTCUSDT").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!raw) raw = "BTCUSDT";
    var quotes = ["USDT", "USDC", "BUSD", "USD", "BTC", "ETH"];
    for (var i = 0; i < quotes.length; i++) {
      var q = quotes[i];
      if (raw.length > q.length && raw.slice(-q.length) === q) {
        return { symbol: raw, base: raw.slice(0, -q.length), quote: q };
      }
    }
    return { symbol: raw + "USDT", base: raw, quote: "USDT" };
  }

  /* GET JSON with a hard timeout. Rejects with a short Error on HTTP
     failure (including the venue's own message when it sends one),
     network failure, bad JSON, or timeout. */
  function fetchJson(url, timeoutMs) {
    if (typeof fetch !== "function") {
      return Promise.reject(new Error("fetch unavailable"));
    }
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = null;
    var work = (async function () {
      var res = await fetch(url, ctl ? { signal: ctl.signal } : undefined);
      if (!res) throw new Error("empty response");
      if (res.ok === false) {
        var detail = "";
        try {
          var body = await res.json();
          detail = (body && (body.msg || body.message || body.retMsg)) || "";
        } catch (e) { /* non-JSON error body: status alone will do */ }
        throw new Error("HTTP " + res.status + (detail ? ": " + detail : ""));
      }
      return res.json();
    })();
    var timeout = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        if (ctl) { try { ctl.abort(); } catch (e) { /* already settled */ } }
        reject(new Error("timeout after " + (timeoutMs || TIMEOUT_MS) + "ms"));
      }, timeoutMs || TIMEOUT_MS);
    });
    return Promise.race([work, timeout]).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  /* Normalize a raw level list to sorted [[price, qty], ...] numbers,
     best first, duplicate prices summed, capped at LEVELS entries.
     Accepts [price, qty, ...] arrays and {price, qty|amount|size} objects. */
  function normalizeLevels(raw, isBid) {
    if (!Array.isArray(raw)) return [];
    var levels = [];
    for (var i = 0; i < raw.length; i++) {
      var entry = raw[i];
      var price, qty;
      if (Array.isArray(entry)) {
        price = Number(entry[0]);
        qty = Number(entry[1]);
      } else if (entry && typeof entry === "object") {
        price = Number(entry.price);
        qty = Number(entry.qty != null ? entry.qty : (entry.amount != null ? entry.amount : entry.size));
      } else {
        continue;
      }
      if (isFinite(price) && isFinite(qty) && price > 0 && qty > 0) {
        levels.push([price, qty]);
      }
    }
    levels.sort(function (a, b) { return isBid ? b[0] - a[0] : a[0] - b[0]; });
    var merged = [];
    for (var j = 0; j < levels.length; j++) {
      var last = merged[merged.length - 1];
      if (last && last[0] === levels[j][0]) last[1] += levels[j][1];
      else merged.push([levels[j][0], levels[j][1]]);
      if (merged.length >= LEVELS && j + 1 < levels.length && levels[j + 1][0] !== levels[j][0]) break;
    }
    return merged.slice(0, LEVELS).map(function (level) {
      return [clean(level[0]), clean(level[1])];
    });
  }

  function failedVenue(venue, err) {
    return { venue: venue, ok: false, error: shortError(err), mid: null, bids: [], asks: [] };
  }

  function venueResult(venue, rawBids, rawAsks) {
    var bids = normalizeLevels(rawBids, true);
    var asks = normalizeLevels(rawAsks, false);
    if (!bids.length && !asks.length) throw new Error("empty order book");
    var mid = null;
    if (bids.length && asks.length) mid = clean((bids[0][0] + asks[0][0]) / 2);
    else if (bids.length) mid = bids[0][0];
    else mid = asks[0][0];
    return { venue: venue, ok: true, error: null, mid: mid, bids: bids, asks: asks };
  }

  function apiMessage(data, fallback) {
    return new Error((data && (data.msg || data.message || data.retMsg || data["err-msg"])) || fallback);
  }

  /* ---------- venue definitions ---------- */
  /* Each parse() returns { bids, asks } in the venue's raw shape, or
     throws a short Error describing the venue-level failure. */

  var VENUES = [
    {
      venue: "Binance",
      url: function (p) {
        return "https://api.binance.com/api/v3/depth?symbol=" + enc(p.symbol) + "&limit=" + LEVELS;
      },
      parse: function (d) {
        if (!d || !Array.isArray(d.bids) || !Array.isArray(d.asks)) throw apiMessage(d, "unexpected Binance response");
        return { bids: d.bids, asks: d.asks };
      }
    },
    {
      venue: "Bybit",
      url: function (p) {
        return "https://api.bybit.com/v5/market/orderbook?category=spot&symbol=" + enc(p.symbol) + "&limit=" + LEVELS;
      },
      parse: function (d) {
        if (!d || d.retCode !== 0) throw apiMessage(d, "Bybit error" + (d && d.retCode != null ? " " + d.retCode : ""));
        if (!d.result) throw new Error("unexpected Bybit response");
        return { bids: d.result.b, asks: d.result.a };
      }
    },
    {
      venue: "OKX",
      url: function (p) {
        return "https://www.okx.com/api/v5/market/books?instId=" + enc(p.base + "-" + p.quote) + "&sz=" + LEVELS;
      },
      parse: function (d) {
        if (!d || String(d.code) !== "0") throw apiMessage(d, "OKX error" + (d && d.code != null ? " " + d.code : ""));
        var row = Array.isArray(d.data) ? d.data[0] : null;
        if (!row) throw new Error("unexpected OKX response");
        return { bids: row.bids, asks: row.asks };
      }
    },
    {
      venue: "Bitget",
      url: function (p) {
        return "https://api.bitget.com/api/v2/spot/market/orderbook?symbol=" + enc(p.symbol) + "&type=step0&limit=" + LEVELS;
      },
      parse: function (d) {
        if (!d || String(d.code) !== "00000") throw apiMessage(d, "Bitget error" + (d && d.code != null ? " " + d.code : ""));
        if (!d.data) throw new Error("unexpected Bitget response");
        return { bids: d.data.bids, asks: d.data.asks };
      }
    },
    {
      venue: "Gate",
      url: function (p) {
        return "https://api.gateio.ws/api/v4/spot/order_book?currency_pair=" + enc(p.base + "_" + p.quote) + "&limit=" + LEVELS;
      },
      parse: function (d) {
        if (!d || !Array.isArray(d.bids) || !Array.isArray(d.asks)) throw apiMessage(d, "unexpected Gate response");
        return { bids: d.bids, asks: d.asks };
      }
    },
    {
      venue: "HTX",
      url: function (p) {
        return "https://api.huobi.pro/market/depth?symbol=" + enc(p.symbol.toLowerCase()) + "&type=step0";
      },
      parse: function (d) {
        if (!d || d.status !== "ok") throw apiMessage(d, "HTX error");
        if (!d.tick) throw new Error("unexpected HTX response");
        return { bids: d.tick.bids, asks: d.tick.asks };
      }
    },
    {
      venue: "Coinbase",
      url: function (p) {
        var quote = p.quote; /* USDT pair directly: USD book would cross USDT venues on basis */
        return "https://api.exchange.coinbase.com/products/" + enc(p.base + "-" + quote) + "/book?level=2";
      },
      parse: function (d) {
        if (!d || !Array.isArray(d.bids) || !Array.isArray(d.asks)) throw apiMessage(d, "unexpected Coinbase response");
        return { bids: d.bids, asks: d.asks };
      }
    }
  ];

  function fetchVenue(def, parts) {
    return fetchJson(def.url(parts), TIMEOUT_MS)
      .then(function (data) {
        var raw = def.parse(data);
        return venueResult(def.venue, raw.bids, raw.asks);
      })
      .catch(function (err) {
        return failedVenue(def.venue, err);
      });
  }

  /* Merge one side of every healthy venue into price bins of width
     binWidth (~0.05% of mid). Bids round down and asks round up to their
     bin edge so the merged book can never cross itself. */
  function binLevels(venues, side, binWidth, isBid) {
    var bins = new Map();
    venues.forEach(function (venue) {
      venue[side].forEach(function (level) {
        var units = isBid ? Math.floor(level[0] / binWidth) : Math.ceil(level[0] / binWidth);
        var binPrice = clean(units * binWidth);
        if (!(binPrice > 0)) return;
        bins.set(binPrice, (bins.get(binPrice) || 0) + level[1]);
      });
    });
    var out = Array.from(bins.entries()).map(function (entry) {
      return [entry[0], clean(entry[1])];
    });
    out.sort(function (a, b) { return isBid ? b[0] - a[0] : a[0] - b[0]; });
    return out.slice(0, LEVELS);
  }

  /* ---------- 1. aggregated depth ---------- */

  async function aggregatedDepth(symbol) {
    var parts = parseSymbol(symbol);
    try {
      var settled = await Promise.allSettled(VENUES.map(function (def) {
        return fetchVenue(def, parts);
      }));
      var venues = settled.map(function (result, i) {
        return result.status === "fulfilled" ? result.value : failedVenue(VENUES[i].venue, result.reason);
      });
      var okVenues = venues.filter(function (v) { return v.ok; });
      var mids = okVenues
        .map(function (v) { return v.mid; })
        .filter(function (m) { return isFinite(m) && m > 0; })
        .sort(function (a, b) { return a - b; });
      var mid = null;
      if (mids.length) {
        var half = Math.floor(mids.length / 2);
        mid = clean(mids.length % 2 ? mids[half] : (mids[half - 1] + mids[half]) / 2);
      }
      /* Exclude stale/outlier venues whose mid deviates >0.04% from the
         median mid, so one lagging book cannot cross the aggregate. */
      var binVenues = okVenues.filter(function (v) {
        var keep = !mid || Math.abs(v.mid - mid) / mid <= 0.0004;
        if (!keep) v.excluded = true;
        return keep;
      });
      var binWidth = mid ? mid * 0.0001 : null;
      return {
        symbol: parts.symbol,
        mid: mid,
        binWidth: binWidth,
        venues: venues,
        /* Trim levels that cross the median mid (cross-venue dislocation
           noise) so the aggregated ladder never shows a crossed book. */
        bids: binWidth ? binLevels(binVenues, "bids", binWidth, true).filter(function (l) { return l[0] <= mid; }) : [],
        asks: binWidth ? binLevels(binVenues, "asks", binWidth, false).filter(function (l) { return l[0] >= mid; }) : [],
        updatedAt: Date.now()
      };
    } catch (err) {
      return {
        symbol: parts.symbol,
        mid: null,
        binWidth: null,
        venues: VENUES.map(function (def) { return failedVenue(def.venue, err); }),
        bids: [],
        asks: [],
        updatedAt: Date.now()
      };
    }
  }

  /* ---------- 2. whale trades ---------- */

  var lastWhaleVenueName = null;

  function normalizeWhales(trades, minUsd) {
    return trades
      .map(function (t) {
        var usd = t.price * t.qty;
        return {
          price: t.price,
          qty: t.qty,
          usd: Math.round(usd * 100) / 100,
          time: isFinite(t.time) ? t.time : 0,
          isBuyerMaker: !!t.isBuyerMaker,
          venue: t.venue,
          _rawUsd: usd
        };
      })
      .filter(function (t) {
        return isFinite(t.price) && isFinite(t.qty) && t.price > 0 && t.qty > 0 && t._rawUsd >= minUsd;
      })
      .sort(function (a, b) { return b._rawUsd - a._rawUsd; })
      .map(function (t) {
        delete t._rawUsd;
        return t;
      });
  }

  async function whaleTrades(symbol, minUsd) {
    var threshold = (minUsd === null || minUsd === undefined) ? 100000 : Number(minUsd);
    if (!isFinite(threshold) || threshold < 0) threshold = 100000;
    var parts = parseSymbol(symbol);
    try {
      var data = await fetchJson(
        "https://api.binance.com/api/v3/aggTrades?symbol=" + enc(parts.symbol) + "&limit=1000",
        TIMEOUT_MS
      );
      if (!Array.isArray(data)) throw apiMessage(data, "unexpected Binance trades response");
      lastWhaleVenueName = "Binance";
      return normalizeWhales(data.map(function (t) {
        return {
          price: Number(t.p),
          qty: Number(t.q),
          time: Number(t.T),
          isBuyerMaker: !!t.m,
          venue: "Binance"
        };
      }), threshold);
    } catch (binanceErr) {
      try {
        var okx = await fetchJson(
          "https://www.okx.com/api/v5/market/history-trades?instId=" + enc(parts.base + "-" + parts.quote) + "&limit=100",
          TIMEOUT_MS
        );
        if (!okx || String(okx.code) !== "0" || !Array.isArray(okx.data)) {
          throw apiMessage(okx, "OKX trades unavailable");
        }
        lastWhaleVenueName = "OKX";
        return normalizeWhales(okx.data.map(function (t) {
          return {
            price: Number(t.px),
            qty: Number(t.sz),
            time: Number(t.ts),
            /* OKX side is the taker side: a taker sell means the buyer was maker. */
            isBuyerMaker: String(t.side).toLowerCase() === "sell",
            venue: "OKX"
          };
        }), threshold);
      } catch (okxErr) {
        lastWhaleVenueName = null;
        return [];
      }
    }
  }

  function lastWhaleVenue() {
    return lastWhaleVenueName;
  }

  /* ---------- 3. liquidations (Binance futures force orders) ---------- */
  /* No auto-reconnect: onStatus tells the caller what happened
     ("live" | "unavailable" | "closed") and it may re-subscribe. */

  function liquidations(symbol, onEvent, onStatus) {
    var target = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    var lastStatus = null;
    var opened = false;
    var closedByUser = false;

    function report(status) {
      if (status === lastStatus) return;
      lastStatus = status;
      if (typeof onStatus === "function") {
        try { onStatus(status); } catch (e) { /* caller callback must not break the stream */ }
      }
    }
    function emit(event) {
      if (typeof onEvent === "function") {
        try { onEvent(event); } catch (e) { /* caller callback must not break the stream */ }
      }
    }

    var ws = null;
    try {
      if (typeof WebSocket === "undefined") throw new Error("WebSocket unavailable");
      ws = new WebSocket("wss://fstream.binance.com/ws/!forceOrder@arr");
    } catch (err) {
      report("unavailable");
      return function close() { /* nothing was opened */ };
    }

    ws.onopen = function () {
      opened = true;
      if (!closedByUser) report("live");
    };
    ws.onmessage = function (msg) {
      var payload;
      try {
        if (!msg || typeof msg.data !== "string") return;
        payload = JSON.parse(msg.data);
      } catch (e) {
        return;
      }
      var items = Array.isArray(payload) ? payload : [payload];
      items.forEach(function (item) {
        var order = item && item.o ? item.o : item;
        if (!order || !order.s) return;
        var eventSymbol = String(order.s).toUpperCase();
        if (target && eventSymbol !== target) return;
        var price = Number(order.ap) > 0 ? Number(order.ap) : Number(order.p);
        var qty = Number(order.q) > 0 ? Number(order.q) : Number(order.z);
        if (!(price > 0) || !(qty > 0)) return;
        emit({
          symbol: eventSymbol,
          side: String(order.S || "").toUpperCase(),
          price: price,
          qty: qty,
          usd: Math.round(price * qty * 100) / 100,
          time: Number(order.T) || Number(item && item.E) || Date.now()
        });
      });
    };
    ws.onerror = function () {
      if (!opened && !closedByUser) report("unavailable");
    };
    ws.onclose = function () {
      report(closedByUser || opened ? "closed" : "unavailable");
    };

    return function close() {
      if (closedByUser) return;
      closedByUser = true;
      try { ws.close(); } catch (e) { /* already gone */ }
      report("closed");
    };
  }

  /* ---------- export ---------- */

  var api = {
    aggregatedDepth: aggregatedDepth,
    whaleTrades: whaleTrades,
    liquidations: liquidations,
    lastWhaleVenue: lastWhaleVenue
  };

  global.FFT_EXCHANGES = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
