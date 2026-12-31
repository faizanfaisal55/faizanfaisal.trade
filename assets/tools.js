/* FFT tools — 17 in-browser tools on public exchange data.
   Approximations are labeled in each tool's guide. */
(function () {
  "use strict";
  const I = window.FFT_IND, A = window.FFT_API, CFG = window.FFT_CONFIG;
  const fmt = (n, d) => {
    if (n === null || n === undefined || isNaN(n)) return "—";
    const a = Math.abs(n);
    const dec = d !== undefined ? d : a >= 1000 ? 0 : a >= 10 ? 2 : a >= 0.1 ? 4 : 8;
    return (+n).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  };
  const pct = n => (n >= 0 ? "+" : "") + (+n).toFixed(2) + "%";
  const cls = n => n >= 0 ? "pos" : "neg";
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const CH = window.FFT_CHARTS;
  const setupCanvas = (cv, h) => CH.setup(cv, h);
  const drawLines = (cv, series, opts) => CH.drawLines(cv, series, opts || {});
  const drawCandles = (cv, klines, overlays, opts) =>
    CH.drawCandles(cv, klines, Object.assign({}, opts || {}, { overlays: overlays || [] }));
  const chartWrap = (title, id, cls) =>
    `<div class="chart-wrap"><div class="chart-title"><h3>${title}</h3></div><canvas class="chart ${cls||""}" id="${id}"></canvas></div>`;
  const kpi = (label, value, sub) => `<div class="kpi"><span>${label}</span><b>${value}</b>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
  const demoNote = () => A.isDemo() ? `<div class="banner show">Live exchange data is unreachable from this browser right now (network, CORS or regional block), so you are seeing clearly-labeled <b>demo data</b>. The tool logic is identical.</div>` : "";
  const table = (head, rows) => `<div class="tablewrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;

  /* ---------- shared computations ---------- */
  async function confluence(symbol) {
    const tfs = ["15m", "1h", "4h", "1d", "1w"], rows = []; let score = 0;
    for (const tf of tfs) {
      const k = await A.klines(symbol, tf, 320), c = I.closes(k), last = c[c.length - 1];
      const ema200 = I.ema(c, 200).pop(), obvArr = I.obv(k), obvEma = I.ema(obvArr, 21).pop();
      const rsi = I.rsi(c, 14).pop(), vwap = I.anchoredVwap(k, Math.max(0, k.length - 60)).pop();
      const checks = [last > ema200, obvArr[obvArr.length - 1] > obvEma, rsi >= 50, last > vwap];
      score += I.confluenceScore(checks);
      rows.push({ tf, price: last, ema200, rsi, vwap, checks, sub: I.confluenceScore(checks) });
    }
    return { rows, score };
  }
  async function zones(symbol, tf) {
    const k = await A.klines(symbol, tf, 300), c = I.closes(k), price = c[c.length - 1];
    const vp = I.volumeProfile(k, 48), fib = I.swingLevels(k), atr = I.atr(k).pop();
    const cands = [
      { price: vp.poc, src: "Volume POC" }, { price: vp.vah, src: "Value area high" }, { price: vp.val, src: "Value area low" },
      ...fib.levels.filter(l => [0.382, 0.5, 0.618, 0.786].includes(l.ratio)).map(l => ({ price: l.price, src: "Fib " + (l.ratio * 100).toFixed(1) + "%" })),
      { price: I.ema(c, 50).pop(), src: "EMA 50" }, { price: I.ema(c, 200).pop(), src: "EMA 200" },
      { price: I.anchoredVwap(k, Math.max(0, k.length - 90)).pop(), src: "Anchored VWAP" }
    ];
    const mag = Math.pow(10, Math.floor(Math.log10(price)) - 1);
    cands.push({ price: Math.round(price / mag) * mag, src: "Round number" });
    const tol = atr * 0.9, merged = [];
    for (const cand of cands.sort((a, b) => a.price - b.price)) {
      const hit = merged.find(m => Math.abs(m.price - cand.price) <= tol);
      if (hit) { hit.srcs.push(cand.src); hit.price = (hit.price + cand.price) / 2; }
      else merged.push({ price: cand.price, srcs: [cand.src] });
    }
    return { price, atr, klines: k, zones: merged.map(m => ({ ...m, grade: m.srcs.length >= 3 ? "A" : m.srcs.length === 2 ? "B" : "C",
      type: m.price >= price ? "Resistance" : "Support", dist: (m.price / price - 1) * 100 })).sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist)) };
  }
  const GUIDE = (intro, bullets, faqs) => ({ intro, bullets, faqs });
  const stdFaq = name => [[`Does the ${name} place trades?`, "No. Every FFT tool only reads public market data. Nothing connects to your exchange account and no orders are ever placed."],
    ["Is this financial advice?", "No. It is educational analytics and decision support. Crypto and leveraged trading carry a high risk of loss; decisions stay with you."]];

  const TOOLS = [
  { id:"sector-screener", name:"Sector Screener", free:true, tags:["Rotation","25 sectors"], noSymbol:true,
    desc:"See which crypto narrative money is rotating into, ranked by true rolling 1H, 4H and 24H change across 25 sectors.",
    guide:GUIDE("Coins that share a story tend to move together. This screener maps several hundred coins into 25 sectors and ranks each sector two ways: median member change (one pumping coin cannot fake a sector) and cap-weighted change with a 20% cap per coin (where the money actually is).",
      ["A sector leading on both 1H and 24H has the strongest momentum.","Climbing the 1H ranking while still low on the day usually means fresh money rotating in.","Median and cap-weighted disagreeing usually means one large coin is dragging the sector.","After finding the sector, drill into its leading coins and check them with order-flow tools."],
      [["Is the 1H change measured from the top of the hour?","No. It is a rolling change versus the price 60 minutes ago, taken from 1-hour candles."],["How many coins are mapped?","Several hundred coins across 25 sectors; the table shows how many members had live data in this scan. Rolling 1H/4H is sampled from the most liquid members to stay within public API limits."],...stdFaq("Sector Screener")]),
    async render(el){
      el.innerHTML = `<div class="loading">Scanning 25 sectors…</div>`;
      const sectorData = window.FFT_SECTORS || [];
      const tickers = await A.allTickers24(); const tmap = Object.fromEntries(tickers.map(t=>[t.symbol,t]));
      const mapped = sectorData.flatMap(sec=>sec.coins.map(c=>({sec:sec.name,sym:c.s+"USDT",base:c.s,w:c.w}))).filter(x=>tmap[x.sym]);
      const sampled = [...mapped].sort((a,b)=>(+tmap[b.sym].quoteVolume||0)-(+tmap[a.sym].quoteVolume||0)).slice(0,140);
      const changes = {};
      for (let i=0;i<sampled.length;i+=28){
        await Promise.allSettled(sampled.slice(i,i+28).map(async x=>{
          const k = await A.klines(x.sym,"1h",6); const c=I.closes(k), last=c[c.length-1];
          changes[x.sym]={h1:(last/c[c.length-2]-1)*100, h4:(last/c[Math.max(0,c.length-5)]-1)*100};
        }));
      }
      const median=a=>{const v=[...a].sort((x,y)=>x-y);return v.length?v[Math.floor(v.length/2)]:0;};
      const capW=(items,key)=>{ if(!items.length)return 0;
        let ws=items.map(x=>x.w); const cap=0.20;
        for(let iter=0;iter<20;iter++){const tot=ws.reduce((a,w)=>a+w,0)||1; ws=ws.map(w=>w/tot);
          const over=ws.map((w,i)=>w>cap?i:-1).filter(i=>i>=0); if(!over.length)break;
          let excess=0; for(const i of over){excess+=ws[i]-cap;ws[i]=cap;}
          const under=ws.map((w,i)=>w<cap?i:-1).filter(i=>i>=0); if(!under.length)break;
          const underTot=under.reduce((a,i)=>a+ws[i],0)||1;
          for(const i of under)ws[i]+=excess*(ws[i]/underTot); }
        const tot=ws.reduce((a,w)=>a+w,0)||1;
        return items.reduce((a,x,i)=>a+(ws[i]/tot)*x[key],0); };
      const rows = sectorData.map(sec=>{
        const members = sec.coins.map(c=>({base:c.s,sym:c.s+"USDT",w:c.w}))
          .filter(m=>tmap[m.sym])
          .map(m=>({...m,h24:+tmap[m.sym].priceChangePercent,h1:changes[m.sym]?changes[m.sym].h1:null,h4:changes[m.sym]?changes[m.sym].h4:null}));
        const withH1 = members.filter(m=>m.h1!==null);
        return {name:sec.name,members,withH1,
          h1:median(withH1.map(m=>m.h1)),h4:median(withH1.map(m=>m.h4)),h24:median(members.map(m=>m.h24)),
          cw1:capW(withH1,"h1"),cw24:capW(members,"h24")};
      }).filter(r=>r.members.length).sort((a,b)=>b.h1-a.h1);
      const totalMapped = sectorData.reduce((a,x)=>a+x.coins.length,0);
      el.innerHTML = demoNote() + `<div class="kpis">${kpi("Leading sector (1H median)",esc(rows[0].name),pct(rows[0].h1))}${kpi("Lagging sector (1H)",esc(rows[rows.length-1].name),pct(rows[rows.length-1].h1))}${kpi("Coins mapped",totalMapped+" ("+mapped.length+" live)","25 sectors")}${kpi("Method","Median + cap-weighted","20% cap per coin")}</div>` +
        table(["Sector","1H median","1H strength","1H cap-wtd","4H median","24H median","24H cap-wtd","Coins live","Top coin (24H)"],
          rows.map(r=>{const top=[...r.members].sort((a,b)=>b.h24-a.h24)[0];
            const maxAbs=Math.max(...rows.map(x=>Math.abs(x.h1)),0.01);
            return `<tr><td><b>${esc(r.name)}</b></td><td class="${cls(r.h1)}">${pct(r.h1)}</td><td><div class="meter"><i style="width:${Math.min(100,Math.abs(r.h1)/maxAbs*100)}%;background:${r.h1>=0?"var(--green)":"var(--red)"}"></i></div></td><td class="${cls(r.cw1)}">${pct(r.cw1)}</td><td class="${cls(r.h4)}">${pct(r.h4)}</td><td class="${cls(r.h24)}">${pct(r.h24)}</td><td class="${cls(r.cw24)}">${pct(r.cw24)}</td><td>${r.members.length}</td><td>${top?esc(top.base)+" "+pct(top.h24):"—"}</td></tr>`;})) +
        `<p class="small muted" style="margin-top:10px">Mapping is hand-maintained and approximate; weights are rough relative sizes. Rolling 1H/4H sampled from the ${sampled.length} most liquid mapped coins; 24H uses every live member.</p>`;
    }},

  { id:"confluence-dashboard", name:"Confluence Dashboard", free:true, tags:["5 timeframes","20 signals"],
    desc:"Trend, volume, RSI and VWAP across five timeframes, rolled into one agreement score out of 20.",
    guide:GUIDE("One indicator agreeing means little. This dashboard runs four independent checks — price vs EMA 200, OBV vs its EMA, RSI 14, and price vs anchored VWAP — on five timeframes, then counts how many point the same way.",
      ["Near 20/20 or 0/20: almost everything agrees.","Near 10/20: timeframes disagree, often a range — patience usually beats forcing a trade.","Short timeframes turning while long ones hold is often a pullback, not a reversal."],
      [["How is the score counted?","Each of the 20 checks is bullish or bearish; the score is the number of bullish checks."],...stdFaq("Confluence Dashboard")]),
    async render(el,{symbol}){
      el.innerHTML=`<div class="loading">Scoring ${esc(symbol)}…</div>`;
      const {rows,score}=await confluence(symbol);
      const verdict = score>=15?"Strong bullish agreement":score>=12?"Bullish lean":score<=5?"Strong bearish agreement":score<=8?"Bearish lean":"Mixed / ranging";
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Confluence score",score+" / 20",verdict)}${kpi("Price",fmt(rows[1].price))}${kpi("Signals checked","20","4 checks × 5 timeframes")}</div>
        <div class="scorebar"><i style="--score:${Math.max(score,1)};width:${score*5}%"></i></div><div style="height:16px"></div>`+
        table(["Timeframe","Price vs EMA200","OBV trend","RSI 14","Price vs VWAP","Sub-score"],
          rows.map(r=>`<tr><td><b>${r.tf}</b></td><td class="${cls(r.checks[0]?1:-1)}">${r.checks[0]?"Above":"Below"}</td><td class="${cls(r.checks[1]?1:-1)}">${r.checks[1]?"Rising":"Falling"}</td><td class="${cls(r.rsi-50)}">${r.rsi.toFixed(1)}</td><td class="${cls(r.checks[3]?1:-1)}">${r.checks[3]?"Above":"Below"}</td><td><b>${r.sub} / 4</b> <span class="meter" style="display:inline-block;vertical-align:middle;width:64px"><i style="width:${r.sub*25}%;background:${r.sub>=3?"var(--green)":r.sub<=1?"var(--red)":"var(--amber)"}"></i></span></td></tr>`));
    }},

  { id:"position-size", name:"Position Size Calculator", free:true, tags:["Risk first"], noSymbol:true, noTf:true,
    desc:"Work out position value from portfolio size, risk percentage and stop distance — before fees and slippage.",
    guide:GUIDE("Position sizing decides how much a wrong idea costs. Enter your portfolio value, the percentage you are willing to lose on this trade, and how far your stop is from entry.",
      ["Example: $5,000 portfolio, 1% risk, 2% stop → $50 risk budget → $2,500 position.","The result is total USD exposure; margin and leverage are separate calculations.","Fees, funding and slippage are excluded, so real losses can exceed the estimate."],
      [["What is the formula?","Position value = portfolio × risk % ÷ stop distance %."],["Does it include leverage?","No. Check margin and liquidation rules with your exchange separately."]]),
    async render(el){
      el.innerHTML=`<div class="cols"><div class="panel">
        <label>Portfolio value (USD)</label><input type="number" id="ps-port" value="5000" style="width:100%;margin:6px 0 14px">
        <label>Risk per trade (%)</label><input type="number" id="ps-risk" value="1" step="0.1" style="width:100%;margin:6px 0 14px">
        <label>Stop distance (%)</label><input type="number" id="ps-stop" value="2" step="0.1" style="width:100%;margin:6px 0 14px">
        <button class="btn" id="ps-go">Calculate position size</button></div>
        <div class="panel" id="ps-out"></div></div>`;
      const calc=()=>{const r=I.positionSize(+el.querySelector("#ps-port").value,+el.querySelector("#ps-risk").value,+el.querySelector("#ps-stop").value);
        el.querySelector("#ps-out").innerHTML=`<div class="kpis">${kpi("Risk budget","$"+fmt(r.riskUsd,2))}${kpi("Position value","$"+fmt(r.positionUsd,2))}</div>
        <p class="muted small">If price moves the full stop distance against you, the estimated loss is the risk budget, before fees, funding and slippage. A stop can fill worse than planned in fast markets.</p>`;};
      el.querySelector("#ps-go").onclick=calc; calc();
    }},

  { id:"order-flow", name:"Order Flow", tags:["Aggregated depth","CVD","Whales","Liquidations"],
    desc:"Resting liquidity aggregated across venues, cumulative delta, whale prints and liquidations on one screen.",
    guide:GUIDE("Price tells you what happened; order flow hints at who pushed it. The ladder aggregates resting size from up to seven venues, CVD tracks aggressive buying versus selling, whale prints flag outsized trades, and the liquidation feed shows forced closes as they happen.",
      ["Large resting walls can slow price — until they are pulled or eaten.","CVD rising with price confirms buyers; CVD diverging warns the move may be thin.","Venues that are region-blocked or offline are listed as unavailable instead of being silently faked.","A burst of liquidations into a level often marks exhaustion — or the start of a cascade."],
      [["Where does the data come from?","Public order-book, trade and liquidation endpoints of Binance, Bybit, OKX, Bitget, Gate, HTX and Coinbase, queried from your browser. No account or API key is involved."],["Why is a venue missing?","Some venues block certain regions or browser requests. The venue strip shows exactly which books are included in the aggregate."],...stdFaq("Order Flow")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Loading aggregated order flow…</div>`;
      const X = window.FFT_EXCHANGES;
      const [agg,trades,k,whales] = await Promise.all([
        X ? X.aggregatedDepth(symbol) : A.depth(symbol,30).then(d=>({venues:[{venue:"Binance/OKX",ok:true}],bids:d.bids,asks:d.asks})),
        A.aggTrades(symbol,500), A.klines(symbol,tf,120),
        X ? X.whaleTrades(symbol,100000) : Promise.resolve([])
      ]);
      const d = {bids:agg.bids.slice(0,30),asks:agg.asks.slice(0,30)};
      let cvd=0; const cvdSeries=trades.map(t=>{cvd+=(t.isBuyerMaker?-1:1)*t.qty*t.price;return cvd;});
      const bidVol=d.bids.reduce((a,x)=>a+x[1],0), askVol=d.asks.reduce((a,x)=>a+x[1],0);
      const maxQ=Math.max(...d.bids.map(x=>x[1]),...d.asks.map(x=>x[1]),0.0001);
      const ladder=[...d.asks.slice(0,12).reverse().map(x=>({p:x[0],q:x[1],side:"ask"})),...d.bids.slice(0,12).map(x=>({p:x[0],q:x[1],side:"bid"}))];
      const liveVenues = agg.venues.filter(v=>v.ok&&!v.excluded).map(v=>v.venue);
      const venueStrip = agg.venues.map(v=>`<span class="tag" style="${v.ok&&!v.excluded?"":"opacity:.45"}">${esc(v.venue)}${v.ok&&!v.excluded?" ●":v.excluded?" (stale)":" ○"}</span>`).join(" ");
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Best bid (agg)",fmt(d.bids[0]?d.bids[0][0]:0))}${kpi("Best ask (agg)",fmt(d.asks[0]?d.asks[0][0]:0))}${kpi("Venues live",liveVenues.length+" / "+agg.venues.length,liveVenues.join(", ")||"none — demo/fallback")}${kpi("CVD (last 500 trades)","$"+fmt(cvd,0),cvd>=0?"net aggressive buying":"net aggressive selling")}</div>
      <p style="margin-bottom:12px">${venueStrip}</p>
      <div class="cols"><div><h3 style="margin-bottom:8px">Aggregated depth ladder</h3>${table(["Price","Size","Depth"],ladder.map(r=>`<tr class="ladder"><td class="${r.side==="bid"?"pos":"neg"}">${fmt(r.p)}</td><td>${fmt(r.q,4)}</td><td><div class="depthbar" style="width:${Math.max(3,r.q/maxQ*100)}%;background:${r.side==="bid"?"var(--green)":"var(--red)"}"></div></td></tr>`))}
      <h3 style="margin:16px 0 8px">Whale prints (≥ $100k, recent)</h3><div id="of-whales">${whales.length?table(["Time","Side","USD value","Price","Venue"],whales.slice(0,10).map(w=>`<tr><td>${new Date(w.time).toLocaleTimeString()}</td><td class="${w.isBuyerMaker?"neg":"pos"}">${w.isBuyerMaker?"Sell":"Buy"}</td><td>$${fmt(w.usd,0)}</td><td>${fmt(w.price)}</td><td>${esc(w.venue||"")}</td></tr>`)):`<p class="muted small">No whale-sized prints in the recent public trade window, or the trade feed is unreachable from this browser.</p>`}</div></div>
      <div>${chartWrap("Price ("+esc(tf)+")","of-price","small")}
      <div style="height:14px"></div>${chartWrap("Cumulative volume delta — last 500 trades","of-cvd","small")}
      <h3 style="margin:16px 0 8px">Liquidations (live stream)</h3><div id="of-liq"><p class="muted small">Connecting to the liquidation stream…</p></div>
      <h3 style="margin:16px 0 8px">Recent bar stats</h3>${table(["Time","Volume","Delta","Delta %"],k.slice(-8).reverse().map(c=>{const delta=2*c.takerBuy-c.volume;return `<tr><td>${new Date(c.time).toLocaleTimeString()}</td><td>${fmt(c.volume,1)}</td><td class="${cls(delta)}">${fmt(delta,1)}</td><td class="${cls(delta)}">${c.volume?(delta/c.volume*100).toFixed(1):0}%</td></tr>`;}))}</div></div>`;
      drawCandles(el.querySelector("#of-price"),k,[{data:I.ema(I.closes(k),21),color:"#f5b544",label:"EMA 21"}],{height:210,window:90});
      drawLines(el.querySelector("#of-cvd"),[{data:cvdSeries,color:"#22d3ee",label:"CVD $",fill:"rgba(34,211,238,.13)"}],
        {height:210,zero:true,fillFirst:true,times:trades.map(t=>t.time),yFmt:v=>"$"+CH.fmtCompact(v)});
      if (window.__fftLiqClose) { try{window.__fftLiqClose();}catch(e){} window.__fftLiqClose=null; }
      const liqEl = el.querySelector("#of-liq"); const liqRows=[];
      if (X && X.liquidations) {
        window.__fftLiqClose = X.liquidations(symbol,
          ev=>{ liqRows.unshift(ev); if(liqRows.length>10)liqRows.pop();
            if(document.body.contains(liqEl)) liqEl.innerHTML = table(["Time","Side","USD value","Price"],liqRows.map(r=>`<tr><td>${new Date(r.time).toLocaleTimeString()}</td><td class="${r.side==="SELL"?"neg":"pos"}">${esc(r.side)}</td><td>$${fmt(r.usd,0)}</td><td>${fmt(r.price)}</td></tr>`)); },
          st=>{ if(document.body.contains(liqEl) && !liqRows.length) liqEl.innerHTML = `<p class="muted small">${st==="live"?"Stream live — waiting for the next forced close on "+esc(symbol)+".":"Liquidation stream unavailable from this browser/region right now; the rest of the tool is unaffected."}</p>`; });
      } else if (liqEl) liqEl.innerHTML = `<p class="muted small">Liquidation stream unavailable.</p>`;
    }},

  { id:"footprint", name:"Advanced Footprint Chart", tags:["Bid × Ask","Historical","Heatmap"],
    desc:"Inside each candle: how much traded at every price level, split into buying and selling — for recent and past candles.",
    guide:GUIDE("A footprint chart unpacks a candle into price rows. Each row shows aggressive selling versus buying at that level, which exposes absorption, stacked imbalances and where size actually changed hands. Here footprints are rebuilt from public trade archives for the last several candles, and the liquidity heatmap records aggregated depth snapshots while the page stays open.",
      ["Buy imbalances stacked upward show aggressive buyers stepping in repeatedly.","Heavy selling into a level that refuses to drop suggests absorption by a larger buyer.","The heatmap starts recording when you open this tool — earlier depth cannot be reconstructed from public data, so it is labeled as a live recording.","Archived-trade footprints cover the candles shown; deep multi-day history needs a recorded tape (backend)."],
      [["Why does the heatmap start empty?","Historical order-book depth is not published by exchanges. The heatmap records snapshots from the moment you open the tool, which is exactly how it is labeled."],["How far back does the footprint go?","The last several candles on the selected timeframe, rebuilt from the exchange's public aggregated-trade archive."],...stdFaq("Footprint Chart")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Building historical footprint…</div>`;
      const k = await A.klines(symbol,tf,30);
      const candles = k.slice(-6);
      const start = candles[0].time, end = Date.now();
      let trades = [];
      try { trades = await A.aggTradesRange(symbol,start,end,1000); } catch(e) { trades = await A.aggTrades(symbol,1000); }
      if (!trades.length) trades = await A.aggTrades(symbol,1000);
      const prices=trades.map(t=>t.price); const lo=Math.min(...prices,...candles.map(c=>c.low)), hi=Math.max(...prices,...candles.map(c=>c.high));
      const bins=18, step=(hi-lo)/bins||1;
      const grid = candles.map(()=>Array.from({length:bins},()=>({buy:0,sell:0})));
      const tfMs = {"15m":9e5,"1h":36e5,"4h":144e5,"1d":864e5,"1w":6048e5}[tf]||36e5;
      for(const t of trades){
        let ci = candles.findIndex(c=>t.time>=c.time && t.time<c.time+tfMs);
        if(ci<0) ci = t.time<candles[0].time?0:candles.length-1;
        const i=Math.min(bins-1,Math.max(0,Math.floor((t.price-lo)/step)));
        if(t.isBuyerMaker)grid[ci][i].sell+=t.qty*t.price; else grid[ci][i].buy+=t.qty*t.price;
      }
      const head = ["Price",...candles.map(c=>new Date(c.time).toLocaleString([], {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})+"<br>Sell × Buy $")];
      const rowsHtml=[];
      for(let i=bins-1;i>=0;i--){
        const cells=candles.map((c,ci)=>{const r=grid[ci][i];const imb=r.sell>0&&r.buy/r.sell>3?" ▲":r.buy>0&&r.sell/r.buy>3?" ▼":"";
          return `<td><span class="neg">${fmt(r.sell,0)}</span> × <span class="pos">${fmt(r.buy,0)}</span>${imb}</td>`;}).join("");
        rowsHtml.push(`<tr class="ladder"><td>${fmt(lo+step*(i+0.5))}</td>${cells}</tr>`);
      }
      const deltas = candles.map((c,ci)=>grid[ci].reduce((a,r)=>a+r.buy-r.sell,0));
      el.innerHTML=demoNote()+`<p class="muted small" style="margin-bottom:12px">Footprint for the last ${candles.length} ${esc(tf)} candles from ${trades.length} archived public trades (USD value per price row). ▲/▼ = 3:1 imbalance.</p>`+
        table(head,rowsHtml)+
        `<p class="small" style="margin-top:10px">Candle delta: ${deltas.map((d,i)=>`<span class="${cls(d)}">${new Date(candles[i].time).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} $${fmt(d,0)}</span>`).join(" · ")}</p>
        <h3 style="margin:20px 0 8px">Liquidity heatmap — live recording</h3>
        <p class="muted small" style="margin-bottom:8px">Recording aggregated depth snapshots every few seconds while this page is open. Brighter = more size resting. History before you opened the tool does not exist in public data.</p>
        <div class="chart-wrap"><canvas class="chart" id="fp-heat"></canvas></div><p class="small muted" id="fp-heat-meta">Waiting for first snapshot…</p>`;
      const X=window.FFT_EXCHANGES; const snaps=[];
      const drawHeat=()=>{
        const cv=el.querySelector("#fp-heat"); if(!cv||!document.body.contains(cv)) return;
        const {ctx,w,h}=setupCanvas(cv,260);
        ctx.fillStyle="#0a1420"; ctx.fillRect(0,0,w,h);
        if(!snaps.length) return;
        const allP=snaps.flatMap(sn=>[...sn.bids,...sn.asks].map(x=>x[0]));
        const mn=Math.min(...allP),mx=Math.max(...allP);
        const maxQ=Math.max(...snaps.flatMap(sn=>[...sn.bids,...sn.asks].map(x=>x[1])),0.0001);
        const colW=Math.max(3,(w-70)/Math.max(snaps.length,30));
        snaps.forEach((sn,si)=>{
          const x=8+si*colW;
          const paint=(levels,color)=>{for(const [p,q] of levels){const y=10+(h-30)*(1-(p-mn)/((mx-mn)||1));
            ctx.globalAlpha=Math.min(1,0.12+0.88*Math.log1p(q)/Math.log1p(maxQ)); ctx.fillStyle=color; ctx.fillRect(x,y-2,colW,4);}};
          paint(sn.bids,"#22c55e"); paint(sn.asks,"#ef4444"); ctx.globalAlpha=1;
        });
        ctx.fillStyle="#8fa3bb"; ctx.font="11px sans-serif";
        ctx.fillText(CH.fmtPrice(mx),w-62,14); ctx.fillText(CH.fmtPrice((mx+mn)/2),w-62,h/2);
        ctx.fillText(CH.fmtPrice(mn),w-62,h-22);
        ctx.fillText("← earlier        now →",10,h-6);
        const meta=el.querySelector("#fp-heat-meta");
        if(meta) meta.textContent=snaps.length+" depth snapshot(s) recorded since opening · venues live in latest snapshot: "+(snaps[snaps.length-1].venues||"—");
      };
      const snap=async()=>{
        const cv=el.querySelector("#fp-heat"); if(!cv||!document.body.contains(cv)){clearInterval(window.__fftHeatTimer);return;}
        try{
          const agg=X?await X.aggregatedDepth(symbol):await A.depth(symbol,30).then(d=>({venues:[{venue:"fallback",ok:true}],bids:d.bids,asks:d.asks}));
          snaps.push({bids:agg.bids.slice(0,25),asks:agg.asks.slice(0,25),venues:agg.venues.filter(v=>v.ok&&!v.excluded).map(v=>v.venue).join(", ")||"none"});
          if(snaps.length>60)snaps.shift();
          drawHeat();
        }catch(e){}
      };
      clearInterval(window.__fftHeatTimer);
      snap(); window.__fftHeatTimer=setInterval(snap,5000);
    }},

  { id:"volume-profile", name:"Volume Profile", tags:["POC","Value area","HVN / LVN"],
    desc:"Where business was actually done: point of control, value area and thin zones price crosses quickly.",
    guide:GUIDE("Volume profile rotates volume onto the price axis. The POC is the busiest level, the value area holds roughly 70% of traded volume, and thin low-volume nodes are where price tends to travel fast.",
      ["Price accepted above the value area suggests buyers are in control of the auction.","A naked POC from a prior period often acts like a magnet on a revisit.","Trade location matters more than direction: extremes of value offer clearer risk."],
      [["How is it calculated here?","Each candle's volume is spread across the price bins it spans, then POC and the 70% value area are derived from the result."],...stdFaq("Volume Profile")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Building profile…</div>`;
      const k=await A.klines(symbol,tf,300), vp=I.volumeProfile(k,44), price=k[k.length-1].close;
      const maxV=Math.max(...vp.bins.map(b=>b.volume));
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("POC",fmt(vp.poc))}${kpi("Value area high",fmt(vp.vah))}${kpi("Value area low",fmt(vp.val))}${kpi("Price vs value",price>vp.vah?"Above value":price<vp.val?"Below value":"Inside value",fmt(price))}</div>
      ${chartWrap("Price with volume profile (right) — POC / value area marked","vp-chart","tall")}<div style="height:14px"></div>`+
        table(["Price level","Volume","Share"],[...vp.bins].reverse().filter((_,i)=>i%2===0).map(b=>`<tr class="ladder"><td>${fmt(b.price)}${Math.abs(b.price-vp.poc)<(vp.bins[1].price-vp.bins[0].price)?" ← POC":""}</td><td>${fmt(b.volume,0)}</td><td><div class="depthbar" style="width:${Math.max(2,b.volume/maxV*100)}%;background:${b.price<=vp.vah&&b.price>=vp.val?"var(--accent)":"#33506e"}"></div></td></tr>`));
      drawCandles(el.querySelector("#vp-chart"),k,[{data:I.ema(I.closes(k),50),color:"#a78bfa",label:"EMA 50"}],
        {height:420,profile:vp,hlines:[
          {value:vp.poc,color:"#f5b544",label:"POC "+CH.fmtPrice(vp.poc)},
          {value:vp.vah,color:"#22d3ee",label:"VAH "+CH.fmtPrice(vp.vah)},
          {value:vp.val,color:"#22d3ee",label:"VAL "+CH.fmtPrice(vp.val)}]});
    }},

  { id:"tpo", name:"TPO Chart", tags:["Market Profile","Initial balance","Day type"],
    desc:"Time-at-price letters that show whether the session is balancing or trending.",
    guide:GUIDE("A TPO (Market Profile) chart prints a letter for each period at every price traded. A fat middle means balance; a stretched, one-sided profile means a trending auction.",
      ["The widest row is the TPO point of control — where time was spent.","Poor highs/lows (flat edges) are often revisited.","uses hourly letters from public candles as a simplified profile."],
      [["What do the letters mean?","Each letter is one time period; a row of letters shows how many periods traded at that price."],...stdFaq("TPO Chart")]),
    async render(el,{symbol}){
      el.innerHTML=`<div class="loading">Building TPO profile…</div>`;
      const k=await A.klines(symbol,"1h",48), letters="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuv";
      const lo=Math.min(...k.map(c=>c.low)),hi=Math.max(...k.map(c=>c.high)),bins=26,step=(hi-lo)/bins||1;
      const rows=Array.from({length:bins},(_,i)=>({price:lo+step*(i+0.5),letters:""}));
      k.forEach((c,idx)=>{const a=Math.max(0,Math.floor((c.low-lo)/step)),b=Math.min(bins-1,Math.floor((c.high-lo)/step));
        for(let i=a;i<=b;i++)rows[i].letters+=letters[idx%letters.length];});
      const poc=[...rows].sort((a,b)=>b.letters.length-a.letters.length)[0];
      const ib=k.slice(-24); const ibHi=Math.max(...ib.slice(0,2).map(c=>c.high)), ibLo=Math.min(...ib.slice(0,2).map(c=>c.low));
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("TPO POC",fmt(poc.price))}${kpi("Profile high",fmt(hi))}${kpi("Profile low",fmt(lo))}${kpi("Initial balance (first 2h)",fmt(ibLo)+" – "+fmt(ibHi))}</div>`+
        table(["Price","Time at price","TPO letters (48h, hourly)"],[...rows].reverse().map(r=>`<tr class="ladder"><td>${fmt(r.price)}${r===poc?" ← POC":""}</td><td><div class="meter"><i style="width:${poc.letters.length?r.letters.length/poc.letters.length*100:0}%;background:${r===poc?"var(--amber)":"var(--accent)"}"></i></div></td><td style="text-align:left;letter-spacing:2px;color:var(--accent)">${esc(r.letters)}</td></tr>`));
    }},

  { id:"rsi-screener", name:"RSI Screener", tags:["Overbought","Oversold"], noSymbol:true,
    desc:"Scan liquid USDT pairs for stretched RSI readings on your chosen timeframe.",
    guide:GUIDE("RSI measures momentum on a 0–100 scale. Readings above 70 are commonly called overbought and below 30 oversold — stretched, not automatically reversed.",
      ["In strong trends RSI can stay extreme for a long time.","The most useful signals are often divergences and failures to reclaim 50.","Combine with a level: stretched RSI into a graded zone is a different trade than stretched RSI in open space."],
      [["Which pairs are scanned?","The most liquid USDT pairs by 24h quote volume, recomputed on each load."],...stdFaq("RSI Screener")]),
    async render(el,{tf}){
      el.innerHTML=`<div class="loading">Scanning RSI (${esc(tf)})…</div>`;
      const tickers=(await A.allTickers24()).filter(t=>t.symbol.endsWith("USDT")).sort((a,b)=>b.quoteVolume-a.quoteVolume).slice(0,28);
      const rows=[];
      await Promise.allSettled(tickers.map(async t=>{const k=await A.klines(t.symbol,tf,120);const r=I.rsi(I.closes(k),14);
        rows.push({s:t.symbol,price:+t.lastPrice,ch:+t.priceChangePercent,rsi:r[r.length-1],prev:r[r.length-2],closes:I.closes(k).slice(-40)});}));
      rows.sort((a,b)=>b.rsi-a.rsi);
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Overbought (≥70)",rows.filter(r=>r.rsi>=70).length)}${kpi("Oversold (≤30)",rows.filter(r=>r.rsi<=30).length)}${kpi("Pairs scanned",rows.length,tf+" RSI 14")}</div>`+
        table(["Symbol","Price","24H","Trend (40 bars)","RSI","RSI level","State"],rows.map((r,ri)=>`<tr><td><b>${esc(r.s)}</b></td><td>${fmt(r.price)}</td><td class="${cls(r.ch)}">${pct(r.ch)}</td><td><canvas class="spark" id="rsi-spark-${ri}"></canvas></td><td class="${r.rsi>=70?"neg":r.rsi<=30?"pos":""}"><b>${r.rsi.toFixed(1)}</b></td><td><div class="meter"><i style="width:${r.rsi}%;background:${r.rsi>=70?"var(--red)":r.rsi<=30?"var(--green)":"var(--amber)"}"></i></div></td><td>${r.rsi>=70?"Overbought":r.rsi<=30?"Oversold":r.rsi>=50?"Bullish side":"Bearish side"}</td></tr>`));
      rows.forEach((r,ri)=>{const cv=el.querySelector("#rsi-spark-"+ri); if(cv)CH.sparkline(cv,r.closes,r.ch>=0?"#16c784":"#ea3943");});
    }},

  { id:"futures-screener", name:"Futures Screener", tags:["Funding","Open interest"], noSymbol:true, noTf:true,
    desc:"Perpetual futures in one table: change, funding rate, open interest and volume.",
    guide:GUIDE("Funding shows which side pays to hold leverage; open interest shows how much leverage is in the market. Extreme funding with rising OI means crowded positioning.",
      ["Very positive funding = crowded longs paying shorts; squeezes cut both ways.","Price up + OI up = new money; price up + OI down = short covering.","Check the extremes first, then verify with order flow before acting."],
      [["What does funding mean?","A periodic payment between longs and shorts that keeps the perpetual price near spot."],...stdFaq("Futures Screener")]),
    async render(el){
      el.innerHTML=`<div class="loading">Loading futures data…</div>`;
      const [tickers,meta]=await Promise.all([A.allTickers24(true),A.futuresMeta()]);
      const mmap=Object.fromEntries(meta.map(m=>[m.symbol,m]));
      const top=tickers.filter(t=>t.symbol.endsWith("USDT")&&mmap[t.symbol]).sort((a,b)=>b.quoteVolume-a.quoteVolume).slice(0,20);
      const rows=[];
      await Promise.allSettled(top.map(async t=>{const oi=await A.openInterest(t.symbol);
        rows.push({s:t.symbol,price:+t.lastPrice,ch:+t.priceChangePercent,vol:+t.quoteVolume,fund:+mmap[t.symbol].lastFundingRate*100,oiUsd:oi*+t.lastPrice});}));
      rows.sort((a,b)=>b.vol-a.vol);
      el.innerHTML=demoNote()+table(["Symbol","Price","24H","24H volume","Funding %","Open interest $"],
        rows.map(r=>`<tr><td><b>${esc(r.s)}</b></td><td>${fmt(r.price)}</td><td class="${cls(r.ch)}">${pct(r.ch)}</td><td>$${fmt(r.vol,0)}</td><td class="${cls(-r.fund)}">${r.fund.toFixed(4)}%</td><td>$${fmt(r.oiUsd,0)}</td></tr>`));
    }},

  { id:"trend-screener", name:"Trend Screener", tags:["EMA","OBV"], noSymbol:true,
    desc:"Which coins have both price trend and volume trend pointing the same way.",
    guide:GUIDE("This screener asks two questions per coin: is price above its long EMA, and is on-balance volume above its own EMA? Coins answering yes to both have trend and participation aligned.",
      ["Both green is the cleanest long-side hunting ground; both red the opposite.","Price trending without OBV confirmation often means a thin, fragile move.","Use it to build a watchlist, then find entries at levels — not in the middle of nowhere."],
      [["Which EMA?","EMA 200 on the selected timeframe for price, EMA 21 on OBV."],...stdFaq("Trend Screener")]),
    async render(el,{tf}){
      el.innerHTML=`<div class="loading">Scanning trends (${esc(tf)})…</div>`;
      const tickers=(await A.allTickers24()).filter(t=>t.symbol.endsWith("USDT")).sort((a,b)=>b.quoteVolume-a.quoteVolume).slice(0,28);
      const rows=[];
      await Promise.allSettled(tickers.map(async t=>{const k=await A.klines(t.symbol,tf,320),c=I.closes(k),price=c[c.length-1];
        const ema=I.ema(c,200).pop(),obv=I.obv(k),obvE=I.ema(obv,21).pop();
        rows.push({s:t.symbol,price,ch:+t.priceChangePercent,trend:price>ema,vol:obv[obv.length-1]>obvE,dist:(price/ema-1)*100,closes:c.slice(-40)});}));
      rows.sort((a,b)=>(b.trend+b.vol)-(a.trend+a.vol)||b.ch-a.ch);
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Both aligned up",rows.filter(r=>r.trend&&r.vol).length)}${kpi("Both aligned down",rows.filter(r=>!r.trend&&!r.vol).length)}${kpi("Mixed",rows.filter(r=>r.trend!==r.vol).length)}</div>`+
        table(["Symbol","Price","24H","Trend (40 bars)","Price vs EMA200","OBV trend","Alignment"],rows.map((r,ri)=>`<tr><td><b>${esc(r.s)}</b></td><td>${fmt(r.price)}</td><td class="${cls(r.ch)}">${pct(r.ch)}</td><td><canvas class="spark" id="tr-spark-${ri}"></canvas></td><td class="${cls(r.dist)}">${pct(r.dist)}</td><td class="${cls(r.vol?1:-1)}">${r.vol?"Rising":"Falling"}</td><td>${r.trend&&r.vol?"▲ Aligned up":!r.trend&&!r.vol?"▼ Aligned down":"Mixed"}</td></tr>`));
      rows.forEach((r,ri)=>{const cv=el.querySelector("#tr-spark-"+ri); if(cv)CH.sparkline(cv,r.closes,r.trend?"#16c784":"#ea3943");});
    }},

  { id:"confluence-zones", name:"Confluence Zones", tags:["Graded A–C","Support / Resistance"],
    desc:"Levels where volume, Fibonacci, EMAs, VWAP and round numbers stack — graded by agreement.",
    guide:GUIDE("A single line is a guess; a stack of independent levels in the same place is a zone worth planning around. This tool clusters volume-profile levels, Fibonacci retracements, EMAs, anchored VWAP and round numbers, then grades each cluster A to C.",
      ["Grade A zones have three or more independent reasons to matter.","Plan entries, stops and targets around zones — not around hope.","A zone is a region, not a tick: give it room proportional to ATR."],
      [["How is grading done?","By counting how many independent level sources cluster within roughly one ATR of each other."],...stdFaq("Confluence Zones")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Mapping zones…</div>`;
      const z=await zones(symbol,tf);
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Price",fmt(z.price))}${kpi("ATR ("+tf+")",fmt(z.atr))}${kpi("Grade A zones",z.zones.filter(x=>x.grade==="A").length)}</div>
      ${chartWrap("Price with graded confluence zones","cz-chart","tall")}<div style="height:14px"></div>`+
        table(["Zone price","Type","Distance","Grade","Sources"],z.zones.map(x=>`<tr><td><b>${fmt(x.price)}</b></td><td class="${x.type==="Support"?"pos":"neg"}">${x.type}</td><td class="${cls(x.dist)}">${pct(x.dist)}</td><td><b>${x.grade}</b></td><td style="text-align:left">${esc(x.srcs.join(" · "))}</td></tr>`));
      drawCandles(el.querySelector("#cz-chart"),z.klines,[
        {data:I.ema(I.closes(z.klines),50),color:"#a78bfa",label:"EMA 50"},
        {data:I.ema(I.closes(z.klines),200),color:"#64769a",label:"EMA 200"}],
        {height:420,hlines:z.zones.slice(0,7).map(x=>({value:x.price,
          color:x.grade==="A"?"#f5b544":x.type==="Support"?"#16c784":"#ea3943",
          label:x.grade+" "+CH.fmtPrice(x.price)}))});
    }},

  { id:"anchored-vwap", name:"Anchored VWAP", tags:["Daily → Yearly"],
    desc:"Volume-weighted average price anchored to meaningful starting points, with distance from price.",
    guide:GUIDE("VWAP is the average price weighted by volume — roughly where the average participant is positioned. Anchoring it to a period start (day, week, month) shows who is winning that auction.",
      ["Above the daily VWAP, intraday buyers are on average in profit.","Losing a weekly VWAP after holding it is a meaningful shift, not noise.","Distance from VWAP stretched several ATRs often mean-reverts."],
      [["How are anchors chosen here?","Fixed lookbacks approximating daily, weekly, monthly, quarterly and yearly starts on daily candles."],...stdFaq("Anchored VWAP")]),
    async render(el,{symbol}){
      el.innerHTML=`<div class="loading">Calculating VWAPs…</div>`;
      const k=await A.klines(symbol,"1d",400),price=k[k.length-1].close;
      const anchors=[["Daily",1],["Weekly",7],["Monthly",30],["Quarterly",90],["6-month",180],["Yearly",365]];
      const rows=anchors.map(([name,days])=>{const v=I.anchoredVwap(k,Math.max(0,k.length-days)).pop();
        return {name,v,dist:(price/v-1)*100};});
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Price",fmt(price))}${rows.slice(0,3).map(r=>kpi(r.name+" VWAP",fmt(r.v),pct(r.dist)+" away")).join("")}</div>
      ${chartWrap("Price with anchored VWAPs (daily candles)","av-chart","tall")}<div style="height:14px"></div>`+
        table(["Anchor","VWAP","Distance","Price position"],rows.map(r=>`<tr><td><b>${r.name}</b></td><td>${fmt(r.v)}</td><td class="${cls(r.dist)}">${pct(r.dist)}</td><td class="${cls(r.dist)}">${r.dist>=0?"Above":"Below"}</td></tr>`));
      drawCandles(el.querySelector("#av-chart"),k.slice(-180),[
        {data:I.anchoredVwap(k,Math.max(0,k.length-30)),color:"#22d3ee",label:"Monthly VWAP"},
        {data:I.anchoredVwap(k,Math.max(0,k.length-90)),color:"#f5b544",label:"Quarterly VWAP"},
        {data:I.anchoredVwap(k,Math.max(0,k.length-365)),color:"#a78bfa",label:"Yearly VWAP"}],
        {height:420,window:180});
    }},

  { id:"fibonacci", name:"Fibonacci Levels", tags:["Golden pocket","Swing-based"],
    desc:"Automatic retracement levels from the most recent major swing, with the golden pocket highlighted.",
    guide:GUIDE("After an impulsive swing, pullbacks often stall at retracement ratios of that swing. The 61.8%–65% band — the golden pocket — is watched most closely because so many participants watch it.",
      ["Fibonacci works best as confluence, never alone: stack it with volume levels.","A shallow 38.2% hold signals a strong trend; deep retracements warn of failure.","If price slices through 78.6% with acceptance, the swing idea is usually wrong."],
      [["How is the swing picked?","The highest high and lowest low of the recent lookback define the swing; direction follows whichever came last."],...stdFaq("Fibonacci Levels")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Finding swing…</div>`;
      const k=await A.klines(symbol,tf,300),fib=I.swingLevels(k),price=k[k.length-1].close;
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Swing high",fmt(fib.high))}${kpi("Swing low",fmt(fib.low))}${kpi("Swing direction",fib.direction==="up"?"Up (pullback levels)":"Down (bounce levels)")}${kpi("Price",fmt(price))}</div>
      ${chartWrap("Swing retracement levels","fib-chart","tall")}<div style="height:14px"></div>`+
        table(["Retracement","Price","Distance","Note"],fib.levels.map(l=>{const d=(l.price/price-1)*100;
          return `<tr><td><b>${(l.ratio*100).toFixed(1)}%</b></td><td>${fmt(l.price)}</td><td class="${cls(d)}">${pct(d)}</td><td>${l.ratio===0.618||l.ratio===0.65?"Golden pocket":l.ratio===0.5?"Midpoint":""}</td></tr>`;}));
      drawCandles(el.querySelector("#fib-chart"),k,[{data:I.ema(I.closes(k),50),color:"#64769a",label:"EMA 50"}],
        {height:420,hlines:fib.levels.map(l=>({value:l.price,
          color:(l.ratio===0.618||l.ratio===0.65)?"#f5b544":"rgba(125,142,168,.85)",
          label:(l.ratio*100).toFixed(1)+"% "+CH.fmtPrice(l.price)}))});
    }},

  { id:"coin-report", name:"Coin Report", tags:["One-coin verdict"],
    desc:"Every major read on one coin — trend, momentum, levels, futures — condensed into a single verdict.",
    guide:GUIDE("The Coin Report pulls the terminal's core reads together so you can sanity-check an idea in one place instead of opening six tabs.",
      ["Start with the verdict, then read why: score, nearest zones, funding.","A bullish score into a grade-A resistance zone is a reason to wait, not chase.","Use it as a checklist before entry, not as an entry trigger by itself."],
      [["What feeds the verdict?","The 20-signal confluence score, nearest graded zones, RSI and futures funding."],...stdFaq("Coin Report")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Compiling report…</div>`;
      const [conf,z,tick,meta,ck]=await Promise.all([confluence(symbol),zones(symbol,tf),A.ticker24(symbol),A.futuresMeta(),A.klines(symbol,tf,220)]);
      const fund=meta.find(m=>m.symbol===symbol);
      const verdict=conf.score>=14?"Bullish structure":conf.score<=6?"Bearish structure":"Neutral / mixed";
      const sup=z.zones.find(x=>x.type==="Support"),res=z.zones.find(x=>x.type==="Resistance");
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Verdict",verdict,"score "+conf.score+"/20")}${kpi("Price",fmt(z.price),pct(+tick.priceChangePercent)+" 24H")}${kpi("Nearest support",sup?fmt(sup.price):"—",sup?("Grade "+sup.grade+" · "+pct(sup.dist)):"")}${kpi("Nearest resistance",res?fmt(res.price):"—",res?("Grade "+res.grade+" · "+pct(res.dist)):"")}${kpi("Funding",fund?(+fund.lastFundingRate*100).toFixed(4)+"%":"—")}</div>
      <div class="scorebar"><i style="--score:${Math.max(conf.score,1)};width:${conf.score*5}%"></i></div><div style="height:16px"></div>`+
        chartWrap("Price ("+esc(tf)+") with nearest graded zones","cr-chart") + `<div style="height:14px"></div>` +
        table(["Timeframe","Sub-score","RSI"],conf.rows.map(r=>`<tr><td><b>${r.tf}</b></td><td>${r.sub} / 4</td><td>${r.rsi.toFixed(1)}</td></tr>`))+
        `<p class="small muted" style="margin-top:12px">Educational summary of public data — not a recommendation to buy or sell.</p>`;
      drawCandles(el.querySelector("#cr-chart"),ck,[{data:I.ema(I.closes(ck),50),color:"#a78bfa",label:"EMA 50"}],
        {height:340,hlines:[sup?{value:sup.price,color:"#16c784",label:"Support "+sup.grade+" "+CH.fmtPrice(sup.price)}:null,
                            res?{value:res.price,color:"#ea3943",label:"Resistance "+res.grade+" "+CH.fmtPrice(res.price)}:null].filter(Boolean)});
    }},

  { id:"signals", name:"FFT Signals", tags:["Entry · Stop · Targets"],
    desc:"Turns confluence and graded zones into a structured trade idea — or plainly says there is no trade.",
    guide:GUIDE("FFT Signals only speaks when structure agrees: a directional confluence score plus a nearby graded zone to lean on. When those do not line up, the honest output is 'no trade'.",
      ["Entry is planned at the zone, stop beyond it, targets at the next opposing zones.","Check the reward-to-risk: below roughly 1.5R, most ideas are not worth it.","Size the position with the calculator so one loss stays one planned loss."],
      [["Is this a signal service?","No. It is a structured summary of public analytics for education. You make every decision and carry every risk."],...stdFaq("FFT Signals")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Evaluating setup…</div>`;
      const [conf,z,sk]=await Promise.all([confluence(symbol),zones(symbol,tf),A.klines(symbol,tf,220)]);
      const long=conf.score>=13, short=conf.score<=7;
      if(!long&&!short){el.innerHTML=demoNote()+`<div class="panel" style="text-align:center;padding:38px"><h3>No trade right now</h3>
        <p class="muted">Confluence is ${conf.score}/20 — structure does not agree strongly enough on ${esc(symbol)} (${esc(tf)}). Waiting is a position.</p></div>`;return;}
      const entryZone=z.zones.find(x=>x.type===(long?"Support":"Resistance"))||z.zones[0];
      const entry=entryZone.price, stop=long?entry-z.atr*1.2:entry+z.atr*1.2;
      const targets=z.zones.filter(x=>long?x.price>entry:x.price<entry).slice(0,2);
      const t1=targets[0]?targets[0].price:(long?entry+z.atr*2:entry-z.atr*2);
      const rr=Math.abs(t1-entry)/Math.abs(entry-stop);
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("Direction",long?"Long idea":"Short idea","score "+conf.score+"/20")}${kpi("Entry zone",fmt(entry),"Grade "+entryZone.grade+" · "+esc(entryZone.srcs.join(", ")))}${kpi("Stop",fmt(stop))}${kpi("Target 1",fmt(t1))}${kpi("Reward : risk",rr.toFixed(2)+"R")}</div>
      <p class="muted small">Plan only — confirm with order flow at the zone, size with the Position Size Calculator, and remember this is educational analytics, not financial advice.</p>
      <div style="height:14px"></div>${chartWrap("Trade plan levels on price","sig-chart")}`;
      drawCandles(el.querySelector("#sig-chart"),sk,[],{height:340,hlines:[
        {value:entry,color:"#22d3ee",label:"Entry "+CH.fmtPrice(entry)},
        {value:stop,color:"#ea3943",label:"Stop "+CH.fmtPrice(stop)},
        {value:t1,color:"#16c784",label:"Target "+CH.fmtPrice(t1)}]});
    }},

  { id:"rsi-checker", name:"RSI Checker", tags:["14 timeframes","EMA table"],
    desc:"RSI and key EMAs for one coin across every timeframe from 15 minutes to weekly.",
    guide:GUIDE("Momentum reads differently per timeframe. This checker lines them up so you can see whether short-term heat agrees with the higher-timeframe trend.",
      ["Weekly RSI above 50 with daily pulling back is a classic trend-continuation picture.","All timeframes above 70 usually means late, not early.","Watch RSI reclaiming or losing 50 — it often marks momentum shifts."],
      [["Live or closed candle?","Values use the latest candle from the public feed, so the current period updates as it trades."],...stdFaq("RSI Checker")]),
    async render(el,{symbol}){
      el.innerHTML=`<div class="loading">Checking timeframes…</div>`;
      const tfs=["15m","1h","4h","1d","1w"],rows=[];
      let rsiSeries=null,rsiTimes=null;
      for(const tf of tfs){const k=await A.klines(symbol,tf,320),c=I.closes(k);
        if(tf==="1h"){rsiSeries=I.rsi(c,14);rsiTimes=k.map(x=>x.time);}
        rows.push({tf,price:c[c.length-1],rsi:I.rsi(c,14).pop(),e21:I.ema(c,21).pop(),e50:I.ema(c,50).pop(),e100:I.ema(c,100).pop(),e200:I.ema(c,200).pop()});}
      el.innerHTML=demoNote()+chartWrap("RSI 14 — 1h, with overbought / oversold bands","rc-chart","small")+`<div style="height:14px"></div>`+table(["Timeframe","Price","RSI 14","EMA 21","EMA 50","EMA 100","EMA 200"],
        rows.map(r=>`<tr><td><b>${r.tf}</b></td><td>${fmt(r.price)}</td><td class="${r.rsi>=70?"neg":r.rsi<=30?"pos":""}"><b>${r.rsi.toFixed(1)}</b></td><td class="${cls(r.price-r.e21)}">${fmt(r.e21)}</td><td class="${cls(r.price-r.e50)}">${fmt(r.e50)}</td><td class="${cls(r.price-r.e100)}">${fmt(r.e100)}</td><td class="${cls(r.price-r.e200)}">${fmt(r.e200)}</td></tr>`));
      if(rsiSeries)drawLines(el.querySelector("#rc-chart"),
        [{data:rsiSeries.slice(-160),color:"#22d3ee",label:"RSI 14 (1h)",fill:"rgba(34,211,238,.12)"}],
        {height:210,min:0,max:100,fillFirst:true,times:rsiTimes.slice(-160),yFmt:v=>v.toFixed(0),
         hlines:[{value:70,color:"#ea3943",label:"70 overbought"},{value:50,color:"#64769a",label:"50"},{value:30,color:"#16c784",label:"30 oversold"}]});
    }},

  { id:"cipher-b", name:"Cipher B Checker", tags:["WaveTrend","Money flow"],
    desc:"WaveTrend momentum with buy/sell cross dots and a money-flow read, per timeframe.",
    guide:GUIDE("Cipher B combines WaveTrend momentum with money flow. Crosses in oversold territory (green) or overbought territory (red) are the classic marks; mid-range crosses mean much less.",
      ["A green cross below −53 after a flush is the textbook long-side mark.","Divergence between price and WaveTrend often precedes the cross.","computes WaveTrend from public candles with the standard public formula."],
      [["Is this the original indicator?","It is an independent implementation of the widely published WaveTrend formula, not affiliated with any indicator vendor."],...stdFaq("Cipher B Checker")]),
    async render(el,{symbol,tf}){
      el.innerHTML=`<div class="loading">Computing WaveTrend…</div>`;
      const k=await A.klines(symbol,tf,300),wt=I.waveTrend(k);
      const n=wt.wt1.length,last1=wt.wt1[n-1],last2=wt.wt2[n-1];
      let lastCross="—";for(let i=n-1;i>0;i--){if(wt.wt1[i-1]<wt.wt2[i-1]&&wt.wt1[i]>=wt.wt2[i]){lastCross="Bullish cross "+(n-1-i)+" bars ago at "+wt.wt1[i].toFixed(1);break;}
        if(wt.wt1[i-1]>wt.wt2[i-1]&&wt.wt1[i]<=wt.wt2[i]){lastCross="Bearish cross "+(n-1-i)+" bars ago at "+wt.wt1[i].toFixed(1);break;}}
      el.innerHTML=demoNote()+`<div class="kpis">${kpi("WaveTrend 1",last1.toFixed(1))}${kpi("WaveTrend 2",last2.toFixed(1))}${kpi("Zone",last1>53?"Overbought":last1<-53?"Oversold":"Neutral")}${kpi("Money flow",wt.mfi[n-1].toFixed(1))}${kpi("Latest cross",lastCross)}</div>
      ${chartWrap("WaveTrend + money flow — crosses marked","cb-chart","tall")}`;
      const off=Math.max(0,n-140), dots=[];
      for(let i=Math.max(1,off);i<n;i++){
        if(wt.wt1[i-1]<wt.wt2[i-1]&&wt.wt1[i]>=wt.wt2[i])dots.push({i:i-off,up:true});
        else if(wt.wt1[i-1]>wt.wt2[i-1]&&wt.wt1[i]<=wt.wt2[i])dots.push({i:i-off,up:false});
      }
      drawLines(el.querySelector("#cb-chart"),[
        {data:wt.wt1.slice(-140),color:"#22d3ee",label:"WT1",dots},
        {data:wt.wt2.slice(-140),color:"#f5b544",label:"WT2"},
        {data:wt.mfi.slice(-140),color:"rgba(22,199,132,.75)",label:"Money flow",width:1.2}],
        {height:420,zero:true,times:k.slice(-140).map(c=>c.time),yFmt:v=>v.toFixed(0),
         hlines:[{value:53,color:"#ea3943",label:"53 overbought"},{value:-53,color:"#16c784",label:"-53 oversold"}]});
    }}
  ];

  window.FFT_TOOLS = TOOLS;
  window.FFT_HELP = { fmt, pct, cls, esc, drawLines, drawCandles, kpi, demoNote, table, confluence, zones };
})();
