/* Audit Track A: live end-to-end calls through assets/api.js and
 * assets/exchanges.js from this VM (node fetch). Records which venue
 * actually served each call (source labels) and headline values, so the
 * fallback chain Binance -> Bybit -> OKX -> demo is observed, not assumed.
 * Prints JSON to stdout. */
"use strict";
const path = require("path");
const API = require(path.join(__dirname, "..", "..", "assets", "api.js"));
const EX = require(path.join(__dirname, "..", "..", "assets", "exchanges.js"));

const slimKlines = k => ({
  source: k.source, n: k.length,
  first: k[0] && { time: k[0].time, close: k[0].close },
  last: k[k.length - 1] && {
    time: k[k.length - 1].time, close: k[k.length - 1].close,
    volume: k[k.length - 1].volume, takerBuy: k[k.length - 1].takerBuy
  },
  takerBuy_null_count: k.filter(c => c.takerBuy === null).length,
  monotonic_time: k.every((c, i) => i === 0 || c.time > k[i - 1].time),
  duplicate_times: k.length - new Set(k.map(c => c.time)).size
});
const slimTicker = t => ({
  source: t.source, symbol: t.symbol, lastPrice: t.lastPrice,
  priceChangePercent: t.priceChangePercent, volume: t.volume,
  quoteVolume: t.quoteVolume, highPrice: t.highPrice, lowPrice: t.lowPrice,
  stale: !!t.stale
});
const slimDepth = d => ({
  source: d.source, bestBid: d.bestBid, bestAsk: d.bestAsk, mid: d.mid,
  spread: d.spread, bid_levels: d.bids.length, ask_levels: d.asks.length,
  top_bid: d.bids[0], top_ask: d.asks[0]
});

(async () => {
  const out = { generated_at_utc: new Date().toISOString() };
  out.klines_futures_1h_limit350 = slimKlines(
    await API.klines("BTCUSDT", "1h", 350, { market: "futures", noCache: true }));
  out.klines_spot_1h_limit50 = slimKlines(
    await API.klines("BTCUSDT", "1h", 50, { market: "spot", noCache: true }));
  out.klines_futures_1d_limit10 = slimKlines(
    await API.klines("BTCUSDT", "1d", 10, { market: "futures", noCache: true }));
  out.klines_futures_3d_limit10 = slimKlines(
    await API.klines("BTCUSDT", "3d", 10, { market: "futures", noCache: true }));
  out.ticker24_spot = slimTicker(await API.ticker24("BTCUSDT", "spot"));
  out.ticker24_futures = slimTicker(await API.ticker24("BTCUSDT", "futures"));
  const allSpot = await API.allTickers24("spot", { noCache: true });
  out.allTickers_spot = {
    source: allSpot.source, n: allSpot.length,
    btc: slimTicker(allSpot.find(t => t.symbol === "BTCUSDT") || {}),
    top_by_quoteVolume: allSpot.slice()
      .sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, 3)
      .map(t => ({ symbol: t.symbol, lastPrice: t.lastPrice, quoteVolume: t.quoteVolume }))
  };
  const allFut = await API.allTickers24("futures", { noCache: true });
  out.allTickers_futures = {
    source: allFut.source, n: allFut.length,
    btc: slimTicker(allFut.find(t => t.symbol === "BTCUSDT") || {})
  };
  out.depth_spot = slimDepth(await API.depth("BTCUSDT", 50, "spot"));
  out.depth_futures = slimDepth(await API.depth("BTCUSDT", 50, "futures"));
  const trFut = await API.aggTrades("BTCUSDT", 100, { market: "futures" });
  out.aggTrades_futures = {
    source: trFut.source, n: trFut.length,
    first: trFut[0], last: trFut[trFut.length - 1],
    sorted_asc: trFut.every((t, i) => i === 0 || t.time >= trFut[i - 1].time)
  };
  const trSpot = await API.aggTrades("BTCUSDT", 100, { market: "spot" });
  out.aggTrades_spot = {
    source: trSpot.source, n: trSpot.length, first: trSpot[0],
    last: trSpot[trSpot.length - 1]
  };
  out.fundingRate = await API.fundingRate("BTCUSDT");
  out.openInterestInfo = await API.openInterestInfo("BTCUSDT");
  const meta = await API.futuresMeta({ noCache: true });
  out.futuresMeta = {
    source: meta.source, n: meta.length,
    btc: meta.find(m => m.symbol === "BTCUSDT") || null,
    funding_null_count: meta.filter(m => m.lastFundingRate === null).length
  };
  const symF = await API.symbols("futures", { noCache: true });
  out.symbols_futures = { source: symF.source, n: symF.length,
    has_BTCUSDT: symF.some(s => s.symbol === "BTCUSDT"),
    has_1000PEPEUSDT: symF.some(s => s.symbol === "1000PEPEUSDT"),
    pepe_like: symF.filter(s => s.symbol.includes("PEPE")).map(s => s.symbol) };
  const symS = await API.symbols("spot", { noCache: true });
  out.symbols_spot = { source: symS.source, n: symS.length,
    has_BTCUSDT: symS.some(s => s.symbol === "BTCUSDT") };
  const hero = await API.heroFeed("BTCUSDT");
  out.heroFeed = {
    venue: hero.venue, lastPrice: hero.lastPrice,
    priceChangePercent: hero.priceChangePercent,
    fundingRate: hero.fundingRate, openInterest_usd: hero.openInterest,
    volume24h: hero.volume24h, bestBid: hero.bestBid, bestAsk: hero.bestAsk,
    spread: hero.spread, bidQty: hero.bidQty, askQty: hero.askQty,
    bidPct: hero.bidPct, qtyUnit: hero.qtyUnit, demo: hero.demo,
    stale: hero.stale, top_bid: hero.bids[0], top_ask: hero.asks[0]
  };
  const strip = await API.tickerStrip();
  out.tickerStrip = { source: strip.source, venue: strip.venue,
    n: strip.length, rows: strip.map(r => ({ symbol: r.symbol, lastPrice: r.lastPrice })) };
  const agg = await EX.aggregatedDepth("BTCUSDT", { freshOnly: true });
  out.aggregatedDepth = {
    source: agg.source, mid: agg.mid, bestBid: agg.bestBid, bestAsk: agg.bestAsk,
    spread: agg.spread, spreadPct: agg.spreadPct, imbalance: agg.imbalance,
    bidPct: agg.bidPct, bidVol: agg.bidVol, askVol: agg.askVol,
    includedVenues: agg.includedVenues,
    venues: agg.venues.map(v => ({
      venue: v.venue, ok: v.ok, error: v.error, mid: v.mid,
      bestBid: v.bestBid, bestAsk: v.bestAsk, spread: v.spread,
      excluded: !!v.excluded, stale: !!v.stale
    })),
    top_bid: agg.bids[0], top_ask: agg.asks[0], empty: agg.empty
  };
  out.sources = API.sources();
  console.log(JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
