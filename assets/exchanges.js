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
    return {
      venue: venue, ok: false, error: shortError(err), mid: null, bids: [], asks: [],
      bestBid: null, bestAsk: null, spread: null
    };
  }

  function venueResult(venue, rawBids, rawAsks) {
    var bids = normalizeLevels(rawBids, true);
    var asks = normalizeLevels(rawAsks, false);
    if (!bids.length && !asks.length) throw new Error("empty order book");
    var mid = null;
    if (bids.length && asks.length) mid = clean((bids[0][0] + asks[0][0]) / 2);
    else if (bids.length) mid = bids[0][0];
    else mid = asks[0][0];
    var bestBid = bids.length ? bids[0][0] : null;
    var bestAsk = asks.length ? asks[0][0] : null;
    return {
      venue: venue, ok: true, error: null, mid: mid, bids: bids, asks: asks,
      bestBid: bestBid, bestAsk: bestAsk,
      crossed: bestBid !== null && bestAsk !== null && bestBid > bestAsk,
      locked: bestBid !== null && bestAsk !== null && bestBid === bestAsk,
      oneSided: !bids.length || !asks.length,
      spread: bids.length && asks.length ? clean(asks[0][0] - bids[0][0]) : null
    };
  }

  /* 1000x spot symbols map to the unscaled OKX instrument, rescaled. */
  function okxBase(p) {
    var m = String(p && p.base || "").match(/^(1000|10000|100000|1000000)([A-Z][A-Z0-9]*)$/);
    return m ? { mult: Number(m[1]), base: m[2] } : { mult: 1, base: p.base };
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
        return "https://www.okx.com/api/v5/market/books?instId=" + enc(okxBase(p).base + "-" + p.quote) + "&sz=" + LEVELS;
      },
      parse: function (d, p) {
        if (!d || String(d.code) !== "0") throw apiMessage(d, "OKX error" + (d && d.code != null ? " " + d.code : ""));
        var row = Array.isArray(d.data) ? d.data[0] : null;
        if (!row) throw new Error("unexpected OKX response");
        var mult = okxBase(p).mult; /* 1000PEPE -> PEPE scaled (A5) */
        if (mult === 1) return { bids: row.bids, asks: row.asks };
        var conv = function (rows) {
          return (rows || []).map(function (x) { return [Number(x[0]) * mult, Number(x[1]) / mult]; });
        };
        return { bids: conv(row.bids), asks: conv(row.asks) };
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

  function fetchVenue(def, parts, timeoutMs) {
    return fetchJson(def.url(parts), timeoutMs || TIMEOUT_MS)
      .then(function (data) {
        var raw = def.parse(data, parts);
        return venueResult(def.venue, raw.bids, raw.asks);
      })
      .catch(function (err) {
        return failedVenue(def.venue, err);
      });
  }

  /* Merge one side of every healthy venue into price bins of width
     binWidth (~0.05% of mid). Bids round down and asks round up to their
     bin edge so the merged book can never cross itself. */
  function binLevels(venues, side, binWidth, isBid, maxLevels) {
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
    return out.slice(0, maxLevels || LEVELS);
  }

  /* ---------- 1. aggregated depth ---------- */

  /* Last-good book per (symbol, venue) — v4.1 stabilization. The
     venue set is fixed (VENUES above); when a venue times out or
     errors on one poll, its last-good book (if younger than
     opts.maxStaleMs, default 45s) is merged in its place and labeled
     stale, so bid/ask totals and imbalance do not swing just because
     a different subset of venues answered this poll. A stale book
     whose mid has drifted >0.04% from the fresh median mid is still
     excluded as an outlier (see below) rather than merged blindly. */
  var lastGoodBooks = new Map(); /* "BTCUSDT|Gate" -> {book, at} */
  var AGG_TIMEOUT_MS = 4000;     /* per-venue, aggregatedDepth only */
  var AGG_MAX_STALE_MS = 45000;

  function cloneBook(v) {
    return {
      venue: v.venue, ok: v.ok, error: v.error, mid: v.mid,
      bids: v.bids.map(function (l) { return [l[0], l[1]]; }),
      asks: v.asks.map(function (l) { return [l[0], l[1]]; }),
      bestBid: v.bestBid, bestAsk: v.bestAsk, spread: v.spread,
      crossed: !!v.crossed, locked: !!v.locked, oneSided: !!v.oneSided
    };
  }
  function clearLastGood() { lastGoodBooks.clear(); }

  /* aggregatedDepth(symbol, opts{rangePct, levels, timeoutMs,
     maxStaleMs, freshOnly})
     rangePct (e.g. 0.0025 = +/-0.25%, up to 0.10 = +/-10%) widens the
     price bins so `levels` rows span that range around mid; default
     bins are 1bp. Per-venue timeout default 4000ms. Venues that fail
     this poll contribute their last-good book (age <= maxStaleMs,
     default 45s; opts.freshOnly disables this) labeled stale.
     Result adds (v4.1, backward compatible): includedVenues /
     freshVenues / staleVenues (names actually merged / fresh /
     last-good), venuesFresh / venuesStale counts, bidPct/askPct
     (0-100), stale (any stale merged), allStale, ts. Per-venue
     entries gain stale/ageMs/fresh fields; a stale-included entry has
     ok:true, stale:true and error = this poll's failure message.
     Empty-book contract: when no venue answers and no last-good book
     is young enough, bids/asks are [], bestBid/bestAsk/mid/spread are
     null (never 0), and `empty:true` + per-venue errors let the UI
     show an honest empty state instead of a fake ladder.
     v4.5.1 (audit A8/B-H1): this is a SPOT book on every venue —
     result.market is always "spot". Crossed venue books are excluded
     and flagged (never trimmed into a fabricated spread); locked
     and one-sided books are kept and flagged; bestBid/bestAsk/spread
     are the raw included tops (spread may be <=0, flagged crossed/
     locked), ladderSpread is the binned-ladder spread, and
     imbalanceScope states imbalance covers displayed bins only. */
  async function aggregatedDepth(symbol, opts) {
    opts = opts || {};
    var parts = parseSymbol(symbol);
    var levels = opts.levels > 0 ? Math.floor(opts.levels) : LEVELS;
    var timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : AGG_TIMEOUT_MS;
    var maxStaleMs = opts.maxStaleMs != null ? opts.maxStaleMs : AGG_MAX_STALE_MS;
    try {
      var settled = await Promise.allSettled(VENUES.map(function (def) {
        return fetchVenue(def, parts, timeoutMs);
      }));
      var now = Date.now();
      var venues = settled.map(function (result, i) {
        var v = result.status === "fulfilled" ? result.value
          : failedVenue(VENUES[i].venue, result.reason);
        var key = parts.symbol + "|" + v.venue;
        if (v.ok && !v.crossed) {
          lastGoodBooks.set(key, { book: cloneBook(v), at: now });
          v.stale = false; v.fresh = true; v.ageMs = 0;
          return v;
        }
        if (v.ok && v.crossed) {
          /* Flagged and excluded below; never merged, never stored. */
          v.stale = false; v.fresh = true; v.ageMs = 0;
          v.excluded = true; v.excludeReason = "crossed book";
          return v;
        }
        var last = opts.freshOnly ? null : lastGoodBooks.get(key);
        if (last && now - last.at <= maxStaleMs) {
          var staleBook = cloneBook(last.book);
          staleBook.ok = true;
          staleBook.stale = true; staleBook.fresh = false;
          staleBook.ageMs = now - last.at;
          staleBook.error = v.error; /* why this poll failed */
          return staleBook;
        }
        v.stale = false; v.fresh = false; v.ageMs = null;
        return v;
      });
      var okVenues = venues.filter(function (v) { return v.ok && !v.crossed; });
      var venuesAnswered = venues.filter(function (v) { return v.ok; }).length;
      /* Median mid from fresh TWO-SIDED venues when any answered, so
         stale books are judged against current prices and one-sided
         tops (mid = top) cannot mutually outlier-exclude each other. */
      var freshTwoSided = okVenues.filter(function (v) { return v.fresh && !v.oneSided; });
      var twoSided = okVenues.filter(function (v) { return !v.oneSided; });
      var midPool = freshTwoSided.length ? freshTwoSided
        : twoSided.length ? twoSided : okVenues;
      var mids = midPool
        .map(function (v) { return v.mid; })
        .filter(function (m) { return isFinite(m) && m > 0; })
        .sort(function (a, b) { return a - b; });
      var mid = null;
      if (mids.length) {
        var half = Math.floor(mids.length / 2);
        mid = clean(mids.length % 2 ? mids[half] : (mids[half - 1] + mids[half]) / 2);
      }
      /* Exclude outlier two-sided venues whose mid deviates >0.04%
         from the median mid. One-sided venues are kept unless their
         top crosses the median mid by >0.04% on the wrong side;
         with no two-sided venue there is no reliable mid to judge
         against, so one-sided books are all kept (flagged). */
      var binVenues = okVenues.filter(function (v) {
        var keep;
        if (!mid || !twoSided.length) keep = true;
        else if (v.oneSided) {
          keep = v.bestBid !== null ? v.bestBid <= mid * 1.0004
                                     : v.bestAsk >= mid * 0.9996;
        } else keep = Math.abs(v.mid - mid) / mid <= 0.0004;
        if (!keep) { v.excluded = true; v.excludeReason = "outlier vs median mid"; }
        return keep;
      });
      var binWidth = null;
      if (mid) {
        binWidth = opts.rangePct > 0
          ? mid * opts.rangePct / levels
          : mid * 0.0001;
      }
      /* Binned ladder: bids at/below mid, asks at/above mid, so a
         locked book (bid==ask==mid) keeps both tops instead of
         being dropped by strict filters. Cross-venue crossed tops
         are flagged on the result, not trimmed into a fake spread. */
      var bids = binWidth ? binLevels(binVenues, "bids", binWidth, true, levels)
        .filter(function (l) { return !twoSided.length || l[0] <= mid; }) : [];
      var asks = binWidth ? binLevels(binVenues, "asks", binWidth, false, levels)
        .filter(function (l) { return !twoSided.length || l[0] >= mid; }) : [];
      if (mid && opts.rangePct > 0) {
        bids = bids.filter(function (l) { return l[0] >= mid * (1 - opts.rangePct); });
        asks = asks.filter(function (l) { return l[0] <= mid * (1 + opts.rangePct); });
      }
      /* Best bid/ask = raw included venue tops (unbinned), reported
         as-is: a crossed/locked aggregate is flagged, never trimmed
         into a fabricated positive spread (audit A8). */
      var rawBids = binVenues.map(function (v) { return v.bestBid; })
        .filter(function (p) { return p !== null; });
      var rawAsks = binVenues.map(function (v) { return v.bestAsk; })
        .filter(function (p) { return p !== null; });
      var bestBid = rawBids.length ? Math.max.apply(null, rawBids) : null;
      var bestAsk = rawAsks.length ? Math.min.apply(null, rawAsks) : null;
      var ladderBestBid = bids.length ? bids[0][0] : null;
      var ladderBestAsk = asks.length ? asks[0][0] : null;
      var bidVol = bids.reduce(function (a, l) { return a + l[1]; }, 0);
      var askVol = asks.reduce(function (a, l) { return a + l[1]; }, 0);
      var includedStale = binVenues.filter(function (v) { return v.stale; });
      var includedFresh = binVenues.filter(function (v) { return v.fresh; });
      return {
        symbol: parts.symbol,
        market: "spot", /* every venue leg is a spot book (B-H1) */
        mid: mid,
        binWidth: binWidth,
        venues: venues,
        venuesLive: binVenues.length,
        venuesAnswered: venuesAnswered,
        crossedVenues: venues.filter(function (v) { return v.crossed; })
          .map(function (v) { return v.venue; }),
        venuesFresh: includedFresh.length,
        venuesStale: includedStale.length,
        venuesTotal: venues.length,
        includedVenues: binVenues.map(function (v) { return v.venue; }),
        freshVenues: includedFresh.map(function (v) { return v.venue; }),
        staleVenues: includedStale.map(function (v) { return v.venue; }),
        stale: includedStale.length > 0,
        allStale: binVenues.length > 0 && includedFresh.length === 0,
        bids: bids,
        asks: asks,
        bestBid: bestBid,
        bestAsk: bestAsk,
        crossed: bestBid !== null && bestAsk !== null && bestBid > bestAsk,
        locked: bestBid !== null && bestAsk !== null && bestBid === bestAsk,
        oneSided: !bids.length || !asks.length,
        ladderBestBid: ladderBestBid,
        ladderBestAsk: ladderBestAsk,
        ladderSpread: ladderBestBid !== null && ladderBestAsk !== null
          ? clean(ladderBestAsk - ladderBestBid) : null,
        spread: bestBid !== null && bestAsk !== null ? clean(bestAsk - bestBid) : null,
        spreadPct: bestBid !== null && bestAsk !== null && mid
          ? (bestAsk - bestBid) / mid * 100 : null,
        bidVol: clean(bidVol),
        askVol: clean(askVol),
        imbalance: bidVol + askVol > 0 ? bidVol / (bidVol + askVol) : null,
        imbalanceScope: "displayed bins only (" + levels + " levels/side" +
          (opts.rangePct > 0 ? ", ±" + (opts.rangePct * 100) + "% range"
                             : ", 1bp bins") + ", spot venues merged)", 
        bidPct: bidVol + askVol > 0 ? bidVol / (bidVol + askVol) * 100 : null,
        askPct: bidVol + askVol > 0 ? askVol / (bidVol + askVol) * 100 : null,
        empty: !bids.length && !asks.length,
        source: !binVenues.length ? "unavailable"
          : includedFresh.length ? "live" : "stale",
        updatedAt: now,
        ts: now
      };
    } catch (err) {
      return {
        symbol: parts.symbol,
        market: "spot",
        mid: null,
        binWidth: null,
        venues: VENUES.map(function (def) { return failedVenue(def.venue, err); }),
        venuesLive: 0,
        venuesAnswered: 0,
        crossedVenues: [],
        venuesFresh: 0,
        venuesStale: 0,
        venuesTotal: VENUES.length,
        includedVenues: [],
        freshVenues: [],
        staleVenues: [],
        stale: false,
        allStale: false,
        bids: [],
        asks: [],
        bestBid: null,
        bestAsk: null,
        crossed: false,
        locked: false,
        oneSided: true,
        ladderBestBid: null,
        ladderBestAsk: null,
        ladderSpread: null,
        spread: null,
        spreadPct: null,
        bidVol: 0,
        askVol: 0,
        imbalance: null,
        imbalanceScope: "displayed bins only (spot venues merged)",
        bidPct: null,
        askPct: null,
        empty: true,
        source: "unavailable",
        updatedAt: Date.now(),
        ts: Date.now()
      };
    }
  }

  /* ---------- 2. whale trades ---------- */

  var lastWhaleVenueName = null;
  var lastWhaleMarketName = null; /* "spot" | "futures" (audit B-H5) */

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
          market: t.market || null,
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

  /* Whale bubbles: sum trades per (candle, price) and keep buckets at
     or above minUsd (reference default $20M; $50M/$100M tiers via the
     argument). Pure function over normalized trades
     [{price, qty, time, isBuyerMaker}] so it is unit-testable and can
     run over any venue's tape. side = dominant aggressive side. */
  function whaleBubbles(trades, candleMs, minUsd) {
    var bucketMs = candleMs > 0 ? candleMs : 3600000;
    var threshold = minUsd === null || minUsd === undefined ? 20000000 : Number(minUsd);
    var groups = new Map();
    (trades || []).forEach(function (t) {
      var price = Number(t.price), qty = Number(t.qty), time = Number(t.time);
      if (!(price > 0) || !(qty > 0) || !isFinite(time)) return;
      var candle = Math.floor(time / bucketMs) * bucketMs;
      var key = candle + "@" + price;
      var g = groups.get(key);
      if (!g) {
        g = { time: candle, price: price, qty: 0, usd: 0, buyUsd: 0, sellUsd: 0, count: 0 };
        groups.set(key, g);
      }
      var usd = price * qty;
      g.qty += qty; g.usd += usd; g.count++;
      if (t.isBuyerMaker) g.sellUsd += usd; else g.buyUsd += usd;
    });
    return Array.from(groups.values())
      .filter(function (g) { return g.usd >= threshold; })
      .map(function (g) {
        return {
          time: g.time, price: g.price, qty: clean(g.qty),
          usd: Math.round(g.usd * 100) / 100,
          buyUsd: Math.round(g.buyUsd * 100) / 100,
          sellUsd: Math.round(g.sellUsd * 100) / 100,
          count: g.count,
          side: g.buyUsd >= g.sellUsd ? "buy" : "sell",
          tier: g.usd >= 100000000 ? 100 : g.usd >= 50000000 ? 50 : 20
        };
      })
      .sort(function (a, b) { return a.time - b.time || b.usd - a.usd; });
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
      lastWhaleVenueName = "Binance"; lastWhaleMarketName = "spot";
      return normalizeWhales(data.map(function (t) {
        return {
          price: Number(t.p),
          qty: Number(t.q),
          time: Number(t.T),
          isBuyerMaker: !!t.m,
          venue: "Binance", market: "spot"
        };
      }), threshold);
    } catch (binanceErr) {
      try {
        /* Bybit linear recent trades (limit 1000) before OKX, whose
           history-trades window caps at 100 prints. */
        var bybit = await fetchJson(
          "https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=" +
            enc(parts.symbol) + "&limit=1000",
          TIMEOUT_MS
        );
        if (!bybit || bybit.retCode !== 0 || !bybit.result || !Array.isArray(bybit.result.list)) {
          throw apiMessage(bybit, "Bybit trades unavailable");
        }
        lastWhaleVenueName = "Bybit"; lastWhaleMarketName = "futures";
        return normalizeWhales(bybit.result.list.map(function (t) {
          return {
            price: Number(t.price),
            qty: Number(t.size),
            time: Number(t.time),
            /* Bybit side is the taker side. */
            isBuyerMaker: String(t.side).toLowerCase() === "sell",
            venue: "Bybit", market: "futures" /* linear perp leg */
          };
        }), threshold);
      } catch (bybitErr) {
      try {
        var okx = await fetchJson(
          "https://www.okx.com/api/v5/market/history-trades?instId=" + enc(okxBase(parts).base + "-" + parts.quote) + "&limit=100",
          TIMEOUT_MS
        );
        if (!okx || String(okx.code) !== "0" || !Array.isArray(okx.data)) {
          throw apiMessage(okx, "OKX trades unavailable");
        }
        lastWhaleVenueName = "OKX"; lastWhaleMarketName = "spot";
        var mult = okxBase(parts).mult;
        return normalizeWhales(okx.data.map(function (t) {
          return {
            price: Number(t.px) * mult,
            qty: Number(t.sz) / mult,
            time: Number(t.ts),
            /* OKX side is the taker side: a taker sell means the buyer was maker. */
            isBuyerMaker: String(t.side).toLowerCase() === "sell",
            venue: "OKX", market: "spot"
          };
        }), threshold);
      } catch (okxErr) {
        lastWhaleVenueName = null; lastWhaleMarketName = null;
        return [];
      }
      }
    }
  }

  function lastWhaleVenue() {
    return lastWhaleVenueName;
  }
  function lastWhaleMarket() {
    return lastWhaleMarketName;
  }

  /* ---------- 3. liquidations (Binance futures force orders) ---------- */

  /* liquidations(symbol, onEvent, onStatus, opts{reconnect, maxRetries})
     Binance futures !forceOrder@arr. Honest status sequence:
     "connecting" -> "live" on open; on drop, "reconnecting" with
     exponential backoff (1s/2s/5s/10s...) up to maxRetries (default
     10), then "unavailable"; user close -> "closed". A quiet stream
     is normal (liquidations are episodic) and is NOT reported as
     dead; close.status() / close.lastEventAt() expose liveness.
     symbol "" or null = whole market. */
  function liquidations(symbol, onEvent, onStatus, opts) {
    opts = opts || {};
    var reconnect = opts.reconnect !== false;
    var maxRetries = opts.maxRetries != null ? opts.maxRetries : 10;
    var target = String(symbol || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    var lastStatus = null;
    var closedByUser = false;
    var retries = 0;
    var timer = null;
    var ws = null;
    var lastEventAt = null;

    function report(status) {
      if (status === lastStatus) return;
      lastStatus = status;
      if (typeof onStatus === "function") {
        try { onStatus(status); } catch (e) { /* caller callback must not break the stream */ }
      }
    }
    function emit(event) {
      lastEventAt = Date.now();
      if (typeof onEvent === "function") {
        try { onEvent(event); } catch (e) { /* caller callback must not break the stream */ }
      }
    }
    function scheduleReconnect() {
      if (closedByUser) return;
      if (!reconnect || retries >= maxRetries) { report("unavailable"); return; }
      retries++;
      report("reconnecting");
      var delay = Math.min(10000, 1000 * Math.pow(2, retries - 1));
      timer = setTimeout(connect, delay);
    }
    function connect() {
      if (closedByUser) return;
      report(retries ? "reconnecting" : "connecting");
      try {
        if (typeof WebSocket === "undefined") throw new Error("WebSocket unavailable");
        ws = new WebSocket("wss://fstream.binance.com/ws/!forceOrder@arr");
      } catch (err) {
        scheduleReconnect();
        return;
      }
      var opened = false;
      ws.onopen = function () {
        opened = true;
        retries = 0;
        if (!closedByUser) report("live");
      };
      ws.onmessage = function (msg) {
        var payload;
        try {
          if (!msg || typeof msg.data !== "string") return;
          payload = JSON.parse(msg.data);
        } catch (e) { return; }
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
            symbol: eventSymbol, market: "futures", venue: "Binance",
            side: String(order.S || "").toUpperCase(),
            price: price,
            qty: qty,
            usd: Math.round(price * qty * 100) / 100,
            time: Number(order.T) || Number(item && item.E) || Date.now()
          });
        });
      };
      ws.onerror = function () { /* onclose follows and drives reconnect */ };
      ws.onclose = function () {
        if (closedByUser) { report("closed"); return; }
        if (!opened && retries === 0 && !reconnect) { report("unavailable"); return; }
        scheduleReconnect();
      };
    }
    connect();

    function close() {
      if (closedByUser) return;
      closedByUser = true;
      if (timer) { clearTimeout(timer); timer = null; }
      try { if (ws) ws.close(); } catch (e) { /* already gone */ }
      report("closed");
    }
    close.status = function () { return lastStatus; };
    close.lastEventAt = function () { return lastEventAt; };
    return close;
  }

  /* ---------- export ---------- */

  var api = {
    aggregatedDepth: aggregatedDepth,
    whaleTrades: whaleTrades,
    whaleBubbles: whaleBubbles,
    aggregateWhales: whaleBubbles,
    liquidations: liquidations,
    lastWhaleVenue: lastWhaleVenue,
    lastWhaleMarket: lastWhaleMarket,
    clearLastGood: clearLastGood,
    venueNames: VENUES.map(function (v) { return v.venue; }),
    _internals: {
      parseSymbol: parseSymbol,
      normalizeLevels: normalizeLevels,
      binLevels: binLevels,
      normalizeWhales: normalizeWhales,
      clearLastGood: clearLastGood,
      lastGoodCount: function () { return lastGoodBooks.size; }
    }
  };

  global.FFT_EXCHANGES = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
