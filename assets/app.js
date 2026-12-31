/* FFT app shell — hash SPA: #/ home, #/tool/<id> tool pages. */
(function () {
  "use strict";
  const CFG = window.FFT_CONFIG, A = window.FFT_API, H = window.FFT_HELP, TOOLS = window.FFT_TOOLS;
  const { esc, fmt, pct } = H;
  const view = document.getElementById("view");
  let refreshTimer = null;

  document.title = CFG.name + " — Crypto Order Flow Terminal";
  document.getElementById("brand-name").textContent = CFG.name;
  document.getElementById("logo-mark").textContent = CFG.shortName;
  document.getElementById("foot-brand").textContent = CFG.name;
  document.getElementById("foot-brand2").textContent = CFG.name;
  document.getElementById("foot-domain").textContent = CFG.domain;
  document.getElementById("year").textContent = new Date().getFullYear();
  document.getElementById("foot-tools").innerHTML = TOOLS.map(t => `<a href="#/tool/${t.id}">${esc(t.name)}</a>`).join(" · ");
  document.getElementById("modal-text").textContent =
    `Open an account with ${CFG.partnerName} using referral code ${CFG.referralCode}, then enter your exchange UID here. We never ask for your password, API keys or funds — only the UID.`;

  const session = () => { try { return JSON.parse(localStorage.getItem("fft_session") || "null"); } catch (e) { return null; } };
  const unlocked = () => localStorage.getItem("fft_unlocked") === "1" || !!session();
  const modal = document.getElementById("unlock-modal");
  const openModal = () => modal.classList.add("show");
  const closeModal = () => modal.classList.remove("show");
  document.getElementById("modal-close").onclick = closeModal;
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  let authMode = "signup";
  const setAuthMode = m => {
    authMode = m;
    document.getElementById("tab-signup").className = "btn small" + (m === "signup" ? "" : " ghost");
    document.getElementById("tab-login").className = "btn small" + (m === "login" ? "" : " ghost");
    document.getElementById("uid-submit").textContent = m === "signup" ? "Create account & unlock" : "Log in & unlock";
    document.getElementById("modal-title").textContent = m === "signup" ? "Unlock all 17 tools — free" : "Welcome back";
  };
  document.getElementById("tab-signup").onclick = () => setAuthMode("signup");
  document.getElementById("tab-login").onclick = () => setAuthMode("login");
  const navCta = document.getElementById("nav-cta");
  const refreshNav = () => {
    const s = session();
    navCta.textContent = s ? ("Account: " + s.email.split("@")[0] + " (log out)") : (unlocked() ? "Enter terminal" : "Sign up free");
  };
  document.getElementById("demo-unlock").onclick = () => { localStorage.setItem("fft_unlocked", "1"); closeModal(); refreshNav(); route(); };
  document.getElementById("uid-submit").onclick = () => {
    const email = document.getElementById("email-input").value.trim().toLowerCase();
    const uid = document.getElementById("uid-input").value.trim();
    const msg = document.getElementById("modal-msg");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = "Please enter a valid email address."; return; }
    if (!/^[A-Za-z0-9-]{4,32}$/.test(uid)) { msg.textContent = "Please enter a valid " + CFG.partnerName + " UID (4–32 letters/numbers)."; return; }
    const users = JSON.parse(localStorage.getItem("fft_users") || "{}");
    if (authMode === "login") {
      if (!users[email]) { msg.textContent = "No account found for this email on this device — sign up first."; return; }
      if (users[email].uid !== uid) { msg.textContent = "That UID does not match this account."; return; }
    } else {
      if (users[email] && users[email].uid !== uid) { msg.textContent = "This email is already registered with a different UID — log in instead."; return; }
      users[email] = { uid, createdAt: users[email] ? users[email].createdAt : Date.now() };
      localStorage.setItem("fft_users", JSON.stringify(users));
    }
    localStorage.setItem("fft_session", JSON.stringify({ email, uid, ts: Date.now() }));
    localStorage.setItem("fft_unlocked", "1"); localStorage.setItem("fft_uid", uid);
    msg.textContent = (authMode === "signup" ? "Account created" : "Logged in") + " — all 17 tools unlocked on this device. Note: partner UID verification is not active yet (placeholder referral program).";
    refreshNav();
    setTimeout(() => { closeModal(); route(); }, 800);
  };
  navCta.onclick = () => {
    if (session()) {
      localStorage.removeItem("fft_session"); localStorage.removeItem("fft_unlocked");
      refreshNav(); route(); return;
    }
    if (unlocked()) { location.hash = "#/tool/sector-screener"; return; }
    openModal();
  };
  refreshNav();

  const ICONS = {
    "sector-screener": '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    "confluence-dashboard": '<circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    "position-size": '<path d="M12 3v18M5 8l7-5 7 5M5 8l-2 6a3.5 3.5 0 0 0 6 0L7 8M19 8l-2 6a3.5 3.5 0 0 0 6 0l-2-6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="scale(.92)"/>',
    "order-flow": '<path d="M3 17l5-6 4 3 6-8 3 4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 21h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    "footprint": '<rect x="4" y="4" width="7" height="7" rx="1.5" fill="currentColor" opacity=".55"/><rect x="13" y="4" width="7" height="7" rx="1.5" fill="currentColor"/><rect x="4" y="13" width="7" height="7" rx="1.5" fill="currentColor"/><rect x="13" y="13" width="7" height="7" rx="1.5" fill="currentColor" opacity=".55"/>',
    "volume-profile": '<path d="M4 20h16M7 20v-6M11 20V6M15 20v-9M19 20v-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    "tpo": '<path d="M5 4h14M12 4v16M8 20h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
    "rsi-screener": '<path d="M3 14c3-8 6-8 9 0s6 8 9 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    "futures-screener": '<path d="M4 19L19 4M9 4h10v10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "trend-screener": '<path d="M3 18l6-7 4 4 8-10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 5h6v6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    "confluence-zones": '<path d="M3 7h18M3 12h18M3 17h18" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".9"/><rect x="7" y="10" width="10" height="4" rx="1" fill="currentColor" opacity=".45"/>',
    "anchored-vwap": '<path d="M12 3v10m0 0l-4-4m4 4l4-4M4 17c3 3 13 3 16 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "fibonacci": '<path d="M12 12m-9 0a9 9 0 1 1 9 9a6 6 0 1 0-6-6a3 3 0 1 1 3 3" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round"/>',
    "coin-report": '<rect x="6" y="3" width="12" height="18" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M9 9h6M9 13h6M9 17h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    "signals": '<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill="currentColor"/>',
    "rsi-checker": '<path d="M4 12h4l2-6 4 12 2-6h4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "cipher-b": '<circle cx="8" cy="12" r="4.5" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="16" cy="12" r="4.5" stroke="currentColor" stroke-width="2" fill="none" opacity=".6"/>'
  };
  const icon = id => `<span class="icon"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ICONS["order-flow"]}</svg></span>`;
  const toolCard = (t, i) => `<div class="card reveal" style="animation-delay:${Math.min(i || 0, 12) * 35}ms">
    <div class="card-top">${icon(t.id)}<span class="pill ${t.free ? "free" : "gated"}">${t.free ? "Free · no signup" : "Free account"}</span></div>
    <h3>${esc(t.name)}</h3><p>${esc(t.desc)}</p>
    <div class="tags">${t.tags.map(x => `<span class="tag">${esc(x)}</span>`).join("")}</div>
    <a class="open" href="#/tool/${t.id}">Open ${esc(t.name)} <span class="arr">→</span></a></div>`;

  function home() {
    view.innerHTML = `
    <div class="wrap hero">
      <span class="pill free eyebrow">● 17 tools · 3 without signup · live public data</span>
      <h1>Price shows the move.<br><span class="hl">Order flow shows the hands behind it.</span></h1>
      <p class="sub">${esc(CFG.name)} is a browser terminal for footprint charts, volume profiles and market-wide screeners. Start with the sector screener, confluence dashboard and position size calculator — no account needed. The remaining tools unlock free with a partner-exchange account.</p>
      <div class="hero-cta">
        <a class="btn" href="#/tool/sector-screener">Enter the terminal →</a>
        <a class="btn ghost" href="#tools">Browse all tools</a>
        <span class="hero-note">No install · no API keys · no card</span>
      </div>
      <div class="stats">
        <div class="stat"><b>17</b><span>Trading tools</span></div>
        <div class="stat"><b>7</b><span>Exchanges in aggregated depth*</span></div>
        <div class="stat"><b id="stat-coins">400+</b><span>Coins mapped in 25 sectors</span></div>
        <div class="stat"><b>$0</b><span>Price — no card, no trial</span></div>
      </div>
      <div class="live-panel reveal">
        <div class="live-head">
          <span class="pair"><span class="live-dot"></span>BTCUSDT · live order-book depth</span>
          <div class="hero-kpis" id="hero-kpis"><span>Last price<b>—</b></span><span>24H change<b>—</b></span><span>Spread<b>—</b></span><span>Bid / ask size<b>—</b></span></div>
        </div>
        <div class="chart-wrap"><canvas class="chart tall" id="hero-depth"></canvas></div>
        <p class="small muted" style="margin-top:12px">Each bar is a price level; its height is the size resting there, and the curve is cumulative depth from the mid. Hover any level to inspect it. Public exchange data, refreshed automatically — a picture of the book, not a forecast. <span id="hero-demo"></span></p>
      </div>
    </div>

    <section id="tools"><div class="wrap">
      <span class="pill">The toolkit</span>
      <h2>Every tool a crypto trader actually opens</h2>
      <p class="lead">Screeners to find the move, order flow to see who is behind it, and levels to know where it should stop. Three tools open without an account.</p>
      <div class="grid">${TOOLS.map(toolCard).join("")}</div>
    </div></section>

    <section id="partner"><div class="wrap"><div class="panel partner">
      <span class="pill gated">Exchange partner</span>
      <h2 style="margin-top:12px">${esc(CFG.shortName)} × ${esc(CFG.partnerName)}</h2>
      <p class="lead">Open your ${esc(CFG.partnerName)} account through our link with code <b>${esc(CFG.referralCode)}</b>, enter your UID when you sign up, and all 17 tools are yours, free.</p>
      <div class="steps">
        <div class="card step"><div class="num">1</div><h3>Join the partner exchange</h3><p>Use our referral link and code ${esc(CFG.referralCode)}.</p></div>
        <div class="card step"><div class="num">2</div><h3>Copy your UID</h3><p>Find it in your exchange profile.</p></div>
        <div class="card step"><div class="num">3</div><h3>Unlock the terminal</h3><p>Enter the UID here and every tool opens.</p></div>
      </div>
      <p style="margin:18px 0"><button class="btn" id="partner-unlock">Unlock with UID</button></p>
      <p class="small muted">${esc(CFG.shortName)} never asks for your exchange password, API keys or funds. Only your UID. Partner name, referral link and code are placeholders in the site config until the referral program is finalized; UID verification is not active yet.</p>
    </div></div></section>

    <section><div class="wrap">
      <span class="pill">Order flow</span>
      <h2 style="margin-top:12px">See where size is resting, not where a line guesses it is</h2>
      <p class="lead">The Order Flow tool puts the depth ladder, cumulative delta, bar stats and whale-sized prints on one screen, so you read the auction instead of guessing it.</p>
      <div class="grid">
        ${[["Session volume profiles","Daily, weekly and monthly profiles with naked POCs."],["Bar stats","Volume, delta and delta % under every candle."],["CVD & divergence","Cumulative delta tracked against price."],["Depth ladder","Resting bids and asks level by level."],["Footprint rows","Bid × ask traded at every price."],["Liquidations & whales","Forced-close prints and whale-sized trades, streamed live where the venue allows."]].map(x => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join("")}
      </div>
    </div></section>

    <section id="how"><div class="wrap">
      <span class="pill">How it works</span><h2>Four questions, asked in order</h2>
      <p class="lead">A setup earns attention only when it survives every step. Each step has its own tools, all reading the same live data.</p>
      <div class="steps">
        <div class="card step"><div class="num">01</div><h3>Screen</h3><p>Sector, RSI, futures and trend screeners cut hundreds of pairs down to the few actually moving.</p></div>
        <div class="card step"><div class="num">02</div><h3>Read the flow</h3><p>Order flow shows whether real size is behind the move: CVD, bar stats, walls and whale prints.</p></div>
        <div class="card step"><div class="num">03</div><h3>Locate the level</h3><p>Volume profile, TPO, VWAPs and Fibonacci stack into graded zones where price should react.</p></div>
        <div class="card step"><div class="num">04</div><h3>Size the risk</h3><p>Turn the zone into entry, stop and targets, then size it so one loss stays one planned loss.</p></div>
      </div>
    </div></section>

    <section><div class="wrap"><div class="cols">
      <div class="panel"><span class="pill">Volume profile & TPO</span>
        <h2 style="margin-top:12px;font-size:26px">Support and resistance, drawn by traded volume</h2>
        <p class="muted">Volume profile shows where the market actually did business: the point of control, the 70% value area and the thin zones price moves through fast. The TPO chart adds time — initial balance and day type — in plain language.</p>
        <p style="margin-top:14px"><a class="btn ghost small" href="#/tool/volume-profile">Explore Volume Profile</a> <a class="btn ghost small" href="#/tool/tpo">Explore TPO</a></p></div>
      <div class="panel"><span class="pill">Screeners</span>
        <h2 style="margin-top:12px;font-size:26px">Scan the whole market in one table</h2>
        <p class="muted">The RSI Screener checks liquid perpetuals for overbought and oversold conditions. The Futures Screener adds funding and open interest. The Sector Screener shows which narrative money is rotating into.</p>
        <p style="margin-top:14px"><a class="btn ghost small" href="#/tool/sector-screener">Open Sector Screener</a> <a class="btn ghost small" href="#/tool/futures-screener">Open Futures Screener</a></p></div>
    </div></div></section>

    <section><div class="wrap">
      <span class="pill">Methodology</span>
      <h2 style="margin-top:12px">Numbers checked against raw exchange data</h2>
      <p class="lead">An indicator that is slightly off is worse than none. Our approach: standard published formulas, closed-candle reads where repainting would mislead, EMAs seeded the conventional way, and every approximation labeled inside its tool guide. Where the browser-only build simplifies — venues that block your region drop out of the aggregated book, footprint history is rebuilt from public trade archives rather than a recorded tape — the tool says so plainly instead of dressing it up.</p>
      <div class="grid">
        ${[["Public data only","Every tool reads public exchange endpoints. No keys, no custody, no order placement."],["No repainting tricks","Momentum reads use the latest available candle and say so; scores do not rewrite history."],["Labeled approximations","Simplified calculations are disclosed in each guide, with the backend upgrade path."]].map(x => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join("")}
      </div>
    </div></section>

    <section><div class="wrap">
      <span class="pill">Why one terminal</span><h2>Stop trading with eight tabs open</h2>
      <div class="cols compare">
        <div class="panel"><h3>The usual setup</h3><ul style="margin:12px 0 0 18px;color:var(--muted)">
          <li>A screener in one tab, an order book in another, charts in a third</li>
          <li>Checking RSI, VWAP and volume by hand before every entry</li>
          <li>Indicators that quietly disagree with the exchange's own candles</li>
          <li>Paying for order-flow and volume-profile tools separately</li></ul></div>
        <div class="panel good"><h3>With ${esc(CFG.name)}</h3><ul style="margin:12px 0 0 18px;color:var(--muted)">
          <li><b>One login</b> for 17 tools that share the same live data</li>
          <li><b>One score</b> per symbol from the Confluence Dashboard</li>
          <li><b>Honest maths</b>, with approximations labeled</li>
          <li><b>Free</b>: no card, no trial, no install</li></ul></div>
      </div>
    </div></section>

    <section id="guides"><div class="wrap">
      <span class="pill">Guides</span><h2>Learn to read the market</h2>
      <p class="lead">Every tool ships with a plain-English guide and FAQ — what it shows, how to read it, and where its limits are. Start with the free tools:</p>
      <div class="grid">${TOOLS.filter(t => t.free).map(toolCard).join("")}</div>
    </div></section>

    <section id="faq"><div class="wrap faq">
      <span class="pill">FAQ</span><h2>Questions traders ask first</h2><div style="height:14px"></div>
      ${[
        [`What is ${CFG.name}?`, "A browser-based crypto trading terminal with 17 tools: order flow, footprint charts, volume profile, TPO, anchored VWAPs, Fibonacci levels, confluence zones, screeners, a coin report, a confluence dashboard, structured trade ideas and a position size calculator. Nothing to install."],
        ["Is it free?", `Yes. The Sector Screener, Confluence Dashboard and Position Size Calculator open with no signup. The other 14 tools need a free account via our partner-exchange referral (code ${CFG.referralCode}) and your UID. No paid plan, no card.`],
        ["Do the tools place trades or need API keys?", "No. Every tool reads public market data only. Nothing places orders and you never enter exchange API keys."],
        ["Where does the data come from?", "Public exchange APIs: aggregated depth tries Binance, Bybit, OKX, Bitget, Gate, HTX and Coinbase and shows which venues answered; candles fall back automatically where a venue is region-blocked. If data is unreachable from your browser, tools show clearly-labeled demo data instead of breaking."],
        ["Is this financial advice or a signal service?", "No. It is educational analytics and decision support. Scores, levels and trade ideas are not recommendations to buy or sell. Crypto and leveraged trading carry a high risk of loss."]
      ].map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}
      <p class="small muted">* Aggregated depth queries seven venues from your browser; venues that are region-blocked or offline are shown as unavailable inside the Order Flow tool rather than silently faked.</p>
    </div></section>`;
    document.getElementById("partner-unlock").onclick = openModal;
    const sc = document.getElementById("stat-coins");
    if (sc && window.FFT_SECTORS) sc.textContent = window.FFT_SECTORS.reduce((a, x) => a + x.coins.length, 0) + "+";
    heroDepth();
    refreshTimer = setInterval(heroDepth, 10000);
  }

  async function heroDepth() {
    const cv = document.getElementById("hero-depth");
    if (!cv) return;
    try {
      const [d, t] = await Promise.all([A.depth(CFG.defaultSymbol, 50), A.ticker24(CFG.defaultSymbol)]);
      const CH = window.FFT_CHARTS;
      const bidSize = d.bids.slice(0, 28).reduce((a, x) => a + x[1], 0);
      const askSize = d.asks.slice(0, 28).reduce((a, x) => a + x[1], 0);
      const kpis = document.getElementById("hero-kpis");
      if (kpis) kpis.innerHTML =
        `<span>Last price<b>${CH.fmtPrice(+t.lastPrice)}</b></span>` +
        `<span>24H change<b class="${+t.priceChangePercent >= 0 ? "pos" : "neg"}">${pct(+t.priceChangePercent)}</b></span>` +
        `<span>Spread<b>${CH.fmtPrice(d.asks[0][0] - d.bids[0][0])}</b></span>` +
        `<span>Bid / ask size<b><span class="pos">${CH.fmtCompact(bidSize)}</span> / <span class="neg">${CH.fmtCompact(askSize)}</span></b></span>`;
      const demo = document.getElementById("hero-demo");
      if (demo) demo.textContent = A.isDemo() ? "Showing demo data — live feed unreachable from this browser." : "";
      CH.drawDepth(cv, d.bids, d.asks, { height: 420, levels: 28 });
    } catch (e) { /* depth() already falls back to demo */ }
  }

  function toolPage(tool) {
    const symbolOpts = CFG.symbols.map(s => `<option ${s === CFG.defaultSymbol ? "selected" : ""}>${s}</option>`).join("");
    const tfOpts = CFG.timeframes.map(s => `<option ${s === "1h" ? "selected" : ""}>${s}</option>`).join("");
    const locked = !tool.free && !unlocked();
    view.innerHTML = `<div class="wrap tool-head">
      <a href="#tools" class="crumb">← All tools</a>
      <div style="display:flex;gap:12px;align-items:center;margin-top:14px;flex-wrap:wrap">
        ${icon(tool.id)}
        <h1>${esc(tool.name)}</h1>
        <span class="pill ${tool.free ? "free" : "gated"}">${tool.free ? "Free · no signup" : "Free account"}</span>
        ${tool.tags.map(x => `<span class="tag">${esc(x)}</span>`).join("")}
      </div>
      <p class="muted" style="max-width:760px;margin-top:8px">${esc(tool.desc)}</p>
      <div class="controls">
        ${tool.noSymbol ? "" : `<label>Symbol</label><select id="ctl-symbol">${symbolOpts}</select>`}
        ${tool.noTf ? "" : `<label>Timeframe</label><select id="ctl-tf">${tfOpts}</select>`}
        <button class="btn small ghost" id="ctl-refresh">Refresh</button>
        <span class="small muted" id="ctl-updated"></span>
      </div>
      <div class="lockwrap panel" id="tool-panel">
        <div id="tool-body"></div>
        ${locked ? `<div class="lockoverlay"><div>
          <h3>This tool is part of the free account</h3>
          <p class="muted" style="margin:10px 0 16px">Unlock all 17 tools with your partner-exchange UID — or use demo unlock to test everything now.</p>
          <button class="btn" id="lock-unlock">Unlock free</button></div></div>` : ""}
      </div>
      <div class="guide" style="max-width:820px">
        <h3>How to read the ${esc(tool.name)}</h3>
        <p class="muted">${esc(tool.guide.intro)}</p>
        <ul>${tool.guide.bullets.map(b => `<li>${esc(b)}</li>`).join("")}</ul>
        <h3>Frequently asked questions</h3>
        <div class="faq">${tool.guide.faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
        <h3>Related tools</h3>
        <p>${TOOLS.filter(t => t.id !== tool.id).slice(0, 4).map(t => `<a href="#/tool/${t.id}">${esc(t.name)}</a>`).join(" · ")}</p>
      </div>
      <div style="height:30px"></div></div>`;
    const body = document.getElementById("tool-body");
    const run = async () => {
      const symbol = (document.getElementById("ctl-symbol") || {}).value || CFG.defaultSymbol;
      const tf = (document.getElementById("ctl-tf") || {}).value || "1h";
      try {
        await tool.render(body, { symbol, tf });
        const u = document.getElementById("ctl-updated");
        if (u) u.textContent = "Updated " + new Date().toLocaleTimeString() + (A.isDemo() ? " · demo data" : " · live public data");
      } catch (e) {
        body.innerHTML = `<div class="banner show">Something failed while loading this tool (${esc(e.message || e)}). Check your connection and press Refresh.</div>`;
      }
    };
    document.getElementById("ctl-refresh").onclick = run;
    ["ctl-symbol", "ctl-tf"].forEach(id => { const el = document.getElementById(id); if (el) el.onchange = run; });
    if (locked) document.getElementById("lock-unlock").onclick = openModal;
    run();
    if (["order-flow", "sector-screener", "futures-screener"].includes(tool.id))
      refreshTimer = setInterval(run, 60000);
    window.scrollTo(0, 0);
  }

  function route() {
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    if (window.__fftHeatTimer) { clearInterval(window.__fftHeatTimer); window.__fftHeatTimer = null; }
    if (window.__fftLiqClose) { try { window.__fftLiqClose(); } catch (e) {} window.__fftLiqClose = null; }
    const hash = location.hash || "#/";
    const m = hash.match(/^#\/tool\/([\w-]+)/);
    if (m) { const tool = TOOLS.find(t => t.id === m[1]); if (tool) return toolPage(tool); }
    home();
    const anchor = hash.replace("#", "");
    if (anchor && anchor !== "/") { const el = document.getElementById(anchor); if (el) el.scrollIntoView(); }
  }
  window.addEventListener("hashchange", route);
  route();
})();
