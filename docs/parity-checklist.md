# Parity Checklist — Faizan Faisal Trades v4 vs alifaisal.trade

## v4 status — 2027-01-01 (integration + final QA)

Ticked `[x]` = implemented in v4 as shipped (verified in code and/or the
v4 screenshot run: 22 views, zero horizontal overflow). Unchecked = genuine
gap or materially partial, with the reason annotated inline. Partial items
are left unchecked on purpose — a tick must mean "a user gets this", not
"something similar exists". Branding: Faizan Faisal Trades / FFT / code FFT /
faizanfaisal.trade. ⚠️ = needs live-browser visual confirmation (text
extraction could not verify).

Headline gaps that remain (all need a backend or content program, phase 3):
real partner UID verification, Singapore geo relay, 35+ drawing tools
(v4: 5), heatmap/depth archive, 14 long-form guides + compare/author pages,
exact reference fonts/colors (unverifiable from text capture).


## v4.1 status — 2027-01-02 (live-comparison fixes)

Live side-by-side comparison (1920×743) found: flat hero background vs
reference full-bleed voxel terrain; hero data slow to first paint,
whole-dollar price, swinging aggregated depth totals; cyan accent +
stacked nav vs orange + floating pill; oversized 2-col tool cards, no
filter tabs, text-only feature sections; Sector Screener table below
fold with 5-min refresh. v4.1 fixes shipped:

- [x] Full-bleed voxel-terrain hero backdrop (canvas, teal front /
  orange back, fades into near-black), headline over it
- [x] Hero live panel: single-venue feed (Bybit → OKX → Binance, first
  success paints, sticky venue), one-decimal price, funding / OI / 24h
  volume / spread / bid-ask % KPIs, 12-row ladder with Mid row,
  scrolling 10-coin ticker, log-scale depth terrain filling its panel
- [x] Aggregated depth stabilized: fixed venue set, per-venue timeout,
  last-good book held per venue, included/stale venues labeled
- [x] Orange single accent, huge all-caps headline (off-white / outline
  / orange), mono eyebrows, floating pill nav, top strip removed
- [x] Compact 4-col tool cards + category filter tabs
- [x] Live mini-widgets in feature sections (aggregated depth ladder
  with clock, 24h VP with POC, RSI snapshot table), guide card visuals,
  first FAQ expanded
- [x] Sector Screener compact terminal: chips, progress bar, strips,
  table above fold, cached/progressive first paint, 60s auto-refresh
- [ ] Exact reference font still unverified (no computed-style access);
  Archivo 900 is the closest free heavy-grotesque match

## Global / model
- [x] 17 tools total, consistent count everywhere (fix reference 15/16 inconsistency)
- [x] 3 no-signup tools: Sector Screener, Confluence Dashboard, Position Size Calculator
- [x] 14 gated tools: free account via BingX referral code FFT + UID entry at signup — UI/flow shipped; partner name/code are config placeholders and UID is not yet verified against the partner (see signup item below)
- [x] No paid plan / no card / no install messaging
- [x] Public market data only; no API keys, no order placement messaging
- [x] Educational / not financial advice disclaimer; "Not a forecast" on live widgets
- [ ] Geo relay note (Singapore relay; US/UK/CA/AU FAQ on every tool) — GAP: no relay/backend in browser-only v4. Instead: Binance→Bybit→OKX fallback, region-blocked venues shown unavailable, clearly-labeled demo data; per-tool FAQ explains the fallback, not a relay
- [ ] Header/nav ⚠️: logo, Tools, Guides, Compare, About/Author, Login, Enter terminal CTA — PARTIAL: logo, Tools, Order flow, How it works, Partner, Guides, FAQ, Log in, Enter terminal, mobile hamburger; no Compare or About/Author pages
- [ ] Footer ⚠️: brand, tool links, guide links, compare links, risk disclaimer, corrections, socials — PARTIAL: brand, all 17 tool links, guide links, risk disclaimer present; no compare links, corrections page or socials
- [ ] Signup/login flow with UID verification states ⚠️ — PARTIAL: signup/login/logout, email+UID validation, demo unlock, localStorage session; GAP: no real partner UID verification (needs partner affiliate API + backend, phase 3) and the UI says so

## Homepage
- [x] Eyebrow strip: 17 tools · 3 without signup
- [x] Hero kicker + price-vs-order-flow two-sentence headline
- [x] Hero subcopy naming 3 free tools + 14 gated, inline tool links
- [x] Hero stats: official partner, tool count, 7 exchanges, 1,004 coins mapped, $0 — ours shows the real mapped count (1,092 coins / 25 sectors), not the reference's 1,004
- [x] Primary CTA "Enter the terminal"
- [x] Live BTC depth visual: bar-per-price-level terrain, mouse fly-over
- [ ] Depth panel: BTCUSDT Perp Bybit Live, last price, bid/ask depth, OI, funding, 24h vol, spread — PARTIAL: last price, 24h change, spread, bid/ask depth, live/demo pill, 2.5s refresh; no OI / funding / 24h-volume KPIs and venue is generic public depth, not pinned Bybit
- [x] Bids/asks balance bar (top 50 levels), 2.5s refresh, source footnote
- [x] Toolkit section header + subcopy (screeners → flow → levels)
- [x] 17 tool cards in reference order, each: badge, name, description, 3–4 tags, Open link
- [x] Badges correct: 3× "Free · no signup", 14× "Free account"
- [x] Partner section: FFT × BingX lockup, code FFT, UID explanation — placeholder partner/code, disclosed in-section
- [x] Partner 3 steps: join BingX / copy UID / unlock in seconds
- [x] Trust line: never asks password/API keys/funds, only UID
- [x] Order-flow section: headline, 7-exchange copy, 6 feature bullets
- [x] How-it-works: 4 numbered steps (Screen / Read flow / Locate level / Size risk) + tool tags
- [x] VP & TPO section: headline, copy, 4 bullets, Explore Volume Profile CTA — v4 has 6 bullets + VP and TPO CTAs
- [x] Verification section: eyebrow, headline, 4 stat cards, EMA/RSI/no-repaint footer line — cards state v4's own method (published formulas, 195 automated tests, labeled limits); reference verification numbers (604/604 etc.) are NOT claimed as ours
- [x] Screeners section: headline + RSI/Futures/Sector copy (+ visual ⚠️) — 3 tool cards instead of a table visual
- [x] Comparison section: usual setup (4 pains) vs FFT (4 wins)
- [x] Guides section: headline, subcopy, guide cards ⚠️ — 6 guide cards deep-linking into in-tool guides; full 14-guide library is a gap below
- [x] FAQ: 8 questions (what / free / order flow / exchanges / accuracy / API keys / TPO / advice)
- [x] Final CTA: eyebrow, headline, account + free-tool buttons ⚠️
- [x] Schema/SEO FAQ duplicate + meta description

## Feature-page template (×17)
- [x] Badge pill (Free · no signup / BingX referral required)
- [x] Headline + intro (what, data, access)
- [x] 4-stat strip
- [x] Live mini-widget where reference has one (Order Flow, RSI Screener, RSI Checker, Anchored VWAP) ⚠️ — v4 goes further: the full live tool renders in-page on every feature page (locked tools show a teaser, never the live tool behind the overlay)
- [x] "What it shows" + one-liner + feature cards
- [x] Guide explainer + subsections (original copy)
- [x] "How to read it" 4 numbered steps + education note
- [ ] Verification block where reference has one (only with v4-verified numbers) — GAP: no per-tool verification block; homepage verification section + docs/accuracy-report.md carry v4's measured numbers instead
- [x] FAQ 5–6 Qs incl. geo-relay + is-it-free — geo answer describes the fallback/demo behavior honestly; there is no relay to describe
- [x] Related tools: 4 cards
- [x] CTA "Try the <tool>"

## Tools — controls & outputs
### 1 Order Flow (gated)
- [x] Candles + CVD (anchor 00:00 UTC / weekly, REST repair) — session (00:00 UTC) / weekly / 24H anchors from exact taker-buy candle delta; no websocket CVD stream, so no REST-repair path exists or is needed
- [ ] Bar Stats volume/delta/%delta, 2.5–3.5σ standout vs 60 bars, source selector (Binance perp default/Bybit/all perps/perp+spot) — PARTIAL: Bar Stats + σ vs prior 60 done; source selector is Futures / Spot / Spot+Futures, no Bybit or all-perps aggregation
- [ ] Session VP D/W/M tabs, VPOC/VAH/VAL/naked POCs, 1s live rebuild — PARTIAL: D/W/M tabs + naked POCs done; rebuilds on refresh / 60s auto-refresh, not 1s
- [ ] Anchored VWAPs D/W/M/Y on chart + session tabs — PARTIAL: D/W/M on chart; yearly anchor lives in the Anchored VWAP tool, not here
- [x] Whale bubbles $20M/$50M/$100M summed per price+candle — summed over the public recent-trades window; older tape needs a recorded backend
- [x] Liquidations live (coin/market) + estimated liq levels — Binance force-order stream when reachable, model levels labeled as a model
- [x] 7-exchange depth ladder ±0.25–10% + wall tags
- [ ] Alerts: whale/liq cascade/walls/CVD divergence; browser/sound/Discord — PARTIAL: all 4 alert types in-page + browser notification; no sound, no Discord (needs backend/webhook identity)
- [x] Delta exactness marks "~" partial, "–" none; symbol search any USDT perp — delta is null/unknown where taker-buy is unpublished (Bybit/OKX candles), never estimated; shell + in-tool symbol search over the full futures universe

### 2 Advanced OF Chart (gated)
- [x] Footprint delta/bid×ask/volume ≤1h, candle POC boxed, delta below
- [x] Stacked imbalances ≥3× diagonal, SI label + line until retest
- [x] Liquidity heatmap recorded 1s from open + combined DOM — recorded from page-open (3s snapshots) beside the aggregated DOM; pre-open history does not exist in public data (archive = backend gap)
- [x] Aggregated spot & futures CVD panes, per-venue toggles — spot/futures toggles; per-venue (7-way) CVD split not offered
- [ ] Profiles: VPSV, visible-range, delta, draggable fixed-range — PARTIAL: VPSV session + visible-range done; no delta profile, no draggable fixed-range
- [ ] Panes: Bar Stats, volume, buy/sell vol, OI + OI delta, funding, premium, L/S, liquidations — PARTIAL: funding, OI + Δ since open, premium as KPIs and bar delta under candles; no dedicated Bar Stats / volume / buy-sell / L/S / liquidation panes
- [ ] 35+ drawing tools, saved per pair + templates — GAP: 5 drawing tools (trendline, horizontal, rectangle, Fibonacci, erase) + price alerts, saved per symbol on-device; no templates
- [x] Price/drawing alerts + bell; 1/2/4 layouts, per-chart coin+TF

### 3 Volume Profile (gated)
- [x] 8 periods D/W/M/15d/2M/3M/6M/1Y; Fine/Normal/Coarse rows
- [x] POC/VAH/VAL developing + previous; HVN/LVN; naked POCs
- [x] Buy/sell split per row (Binance); dual-POC detection — split shown only when taker-buy is real (Binance candles); null elsewhere
- [x] Binance/Bybit, spot+futures, 1m–15m source candles — spot/futures selector with Binance→Bybit→OKX fallback; source candles 1m (daily) to 12h (yearly)

### 4 TPO Chart (gated)
- [x] Letters per 30m; 1–7 sessions + composite; UTC/NY/London clocks + DST
- [x] Time POC/VA + volume POC/VA (1m) — volume POC from 5m candles
- [x] IB (first hour / London 08:00 / NY 09:30), vs 10-session avg, 1.5×/2× extensions
- [x] Open type, open vs prev, Dalton day type, rotation factor — documented heuristics, not exact doctrine
- [x] Poor highs/lows, tails, naked POCs last 20 sessions
- [x] Profile analysis: shape P/b/D/B/trend, controller, star S/R zones, if/then, score

### 5 Sector Screener (FREE)
- [x] 25 sectors, 1,000+ coins, CoinGecko-based map — 1,092 coins mapped
- [ ] Markets: Binance spot / Binance USDT-M / Bybit perps selector — PARTIAL: selector present, but Bybit-perps is not venue-pinned in the data layer (falls back Binance→Bybit→OKX); spot vs futures is real
- [x] Median (default) ⇄ cap-weighted (20% cap) toggle
- [x] Exact rolling 1H/4H/24H table, sortable/ranked
- [x] Rotation strips: leading / rotating in / rotating out (1H vs 1D rank)
- [x] Sector expand → member coins; 5-min auto-refresh

### 6 RSI Screener (gated)
- [x] All USDT perps Binance/Bybit; TF picker 1m–monthly incl. 10m/8h clock-built — universe via Binance→Bybit→OKX fallback, not a venue pin
- [x] OB/OS filter, RSI14 70/30 defaults
- [x] Live + closed ("C") RSI; 15m/1H/4H/D columns
- [ ] Market-cap filter, 1000PEPE mapping, $20M volume fallback; 2/5-min refresh — PARTIAL: cap filter (disables honestly when the cap feed is unavailable), 1000PEPE mapping and 2/5-min refresh done; no $20M volume fallback

### 7 Futures Screener (gated)
- [x] Sortable table all USDT-M perps Binance/Bybit
- [x] Rolling 1H/4H/12H/24H exact; funding + /4h /1h tags; OI USDT; 24H vol; market cap $50M min — rolling windows resolved on 5m candle boundaries in this screener (sector screener uses exact 1m timestamps)
- [x] 2/5-min auto-refresh

### 8 Trend Screener (gated)
- [x] EMA period 10–300 (default 200), TF + market selectors
- [x] Price vs EMA (closed), OBV vs EMA, bars since cross, live flip "→ Yes/No"
- [x] Grouped by 25 sectors; 1,000 candles, TradingView seeding

### 9 Confluence Zones (gated)
- [x] 6 families: VP/VWAP/Fib/EMA/structure/round numbers
- [x] Score → A/B/C grade (families, weights, touches, liquidity)
- [x] Live price ladder, resistance above/support below by distance
- [x] Zone click detail: distance, sources, 4H turns, resting orders, levels inside

### 10 Anchored VWAP (gated)
- [x] 6 anchors D/W/M/Q/6M/Y, developing + previous values
- [x] Distance from price + bias per anchor; live price card
- [x] Candle sources D←15m W←1H M←4H Q←1D Y←1W — v4 uses finer sources (D←5m W←15m M←1h Q←4h 6M/Y←1d), same calendar anchors

### 11 Fibonacci Levels (gated)
- [x] 14 TFs 1m–monthly, 1,000 candles each
- [x] ZigZag 2.5×ATR confirmed swings, skip broken, no repaint
- [x] 0.618/0.65/0.786, golden pocket highlight, cross-TF clusters

### 12 Coin Report (gated)
- [x] 12-vote verdict chips (EMA50 1H/4H/1D, EMA200 1D, RSI 1H/4H/1D, VWAP D/W/M, OBV 4H, taker buys 24h)
- [x] Confluence ladder 0.15% clusters graded around live price
- [x] RSI 15m–1W; EMA 21/50/100/200; Lakhsmi Day idea; funding/OI/volume — idea is FFT Signals (own branding), same day-style structure
- [ ] Live WS price, 5-min full refresh, deep links ?symbol=&exchange= — PARTIAL: 5-min full refresh + copyable ?symbol= deep link; price refreshes on the cycle, no live websocket price

### 13 Confluence Dashboard (FREE)
- [x] Symbol input, BTCUSDT default
- [x] 5 TFs × 4 signals (EMA200, OBV, RSI≥50, matched VWAP) = 20
- [x] Score /20 + per-TF /4, bullish/bearish lean, closed-candle reads
- [x] VWAP matching D↔15m W↔1H M↔4H Q↔1D Y↔1W

### 14 Lakhsmi Signals (gated)
- [x] Scalp/day/swing styles; symbol + exchange — shipped as FFT Signals (own branding)
- [x] Entry market/limit, stop beyond zone swing (≤1 ATR), TP1–TP3
- [x] Confluence count, next S/R in R, "no trade" state (<1R or split votes)
- [x] RSI + WaveTrend divergence inputs

### 15 RSI Checker (gated)
- [x] 14 TFs live + closed RSI; 1,000 candles (1,500 Binance futures)
- [x] EMA 21/50/100/200 table, ±0.15% highlight
- [x] Auto-refresh 15/30/60s, pause when tab hidden

### 16 Cipher B Checker (gated)
- [x] WaveTrend HLC3 (9/12/3), live + closed, all TFs
- [x] Money flow SMA((C−O)/(H−L)×150,60)−2.5
- [x] Dots only beyond ±53 closed; "forming now" live; green/red meaning

### 17 Position Size Calculator (FREE)
- [x] Inputs: portfolio USD, risk %, stop distance % (examples 5000/1/2)
- [x] Calculate button → USD position value (example $2,500)
- [x] Exclusions note: fees/funding/slippage, no leverage/margin — core result excludes them; optional extras estimate quantity/margin separately

## Design tokens ⚠️ (verify visually, then fill exact values)
- [ ] Dark theme bg/panel/line colors sampled from reference — GAP: exact reference colors unverifiable from text capture; v4 uses its own token set (assets/styles.css header documents values)
- [x] Accent color; green/red; footprint purple-sell color — green = buying, purple = selling semantics matched; exact hexes are v4's
- [ ] Display font, UI font, mono/tabular numbers font identified — GAP: reference fonts unverifiable; v4 uses Space Grotesk / Inter / JetBrains Mono as the closest freely-available match
- [x] Type scale: hero, section headlines, eyebrows (uppercase?), body, stat numbers
- [x] Card style: radius, border, shadow, hover state
- [x] Badge pills + tag chips style (free vs gated distinction)
- [x] Button styles: primary/secondary, radius, hover
- [x] Spacing density: marketing airy vs tool dense; section padding, grid gaps
- [x] Table/ladder density, row height, highlight colors
- [x] Responsive breakpoints / mobile nav ⚠️ — verified in v4 screenshots (390px home + free tools, zero overflow; compact brand restored in final QA)

## Accuracy & data
- [ ] Re-verify each claimed number in v4 before publishing (604 dots, 369 TPO, 10,145 swings, 333 3D, 0.000pp, 1e-13, ≤0.0064%, 297 8h, $0 Bar Stats, etc.) — GAP by design: those are the reference's numbers and are not published as ours. v4 publishes only its own measured results (195 tests, known-answer fixtures, live OKX/CoinGecko checks — docs/accuracy-report.md); Binance/Bybit paths still need an unblocked-browser check
- [x] Exchange coverage: ladder 7 venues; charts Binance/Bybit/OKX; tools Binance/Bybit spot+futures — with automatic fallback and per-venue availability shown, never faked
- [ ] Refresh rates: depth 2.5s, session VP 1s, heatmap 1s, RSI 15–60s, screeners 2/5min, sector 5min, coin report 5min+WS — PARTIAL: depth 2.5s ✓, RSI checker 15–60s ✓, screeners 2/5min ✓, sector 5min ✓, coin report 5min (no WS price); session VP 60s not 1s, heatmap snapshots 3s not 1s
- [ ] 24/7 delta collector or honest "~ / –" partial-data marks — PARTIAL by design: no collector (backend gap); honest unknown/partial labeling is implemented (delta null where taker-buy is unpublished, tape-coverage marks on footprint)

## Guides / compare / author
- [ ] 14 guides (OI vs volume, VP vs MP, auction theory, choose trader, 80% rule study, order flow/delta/absorption, funding, sector rotation, position size, footprint, stacked imbalance, CVD divergence, heatmap, fixed-range VP) — original copy, real BTC examples — GAP: 6 homepage guide cards + a guide inside each of the 17 tools; no standalone long-form guide library with dated BTC example tables
- [ ] Guide template: dated example tables, methodology, tool CTA cards, FAQ, disclaimer — PARTIAL: in-tool guides have methodology, FAQ, disclaimer and related-tool CTAs; no dated example tables
- [ ] Compare pages: footprint platforms, MMT, TradingView, TradingLite, Exocharts, crypto screener hub; disclosure + dated — GAP: no compare pages in v4
- [ ] Author/about page: bio, chart-reading method, learning path, guide index, socials — GAP: no author/about page in v4
- [ ] Risk disclaimer + corrections pages — PARTIAL: risk disclaimer in footer + FAQ; no standalone disclaimer/corrections pages
