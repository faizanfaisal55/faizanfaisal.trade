/* Faizan Faisal Trades v4 — app shell.
   Hash SPA: #/ home (section anchors #tools #order-flow #how #partner
   #guides #faq #verification), #/tool/<id> feature/tool pages.
   Consumes window.FFT_CONFIG, window.FFT_TOOLS, window.FFT_HELP (tools.js),
   window.FFT_API (api.js), window.FFT_SECTORS (sectors-data.js) defensively:
   optional tool fields (headline, stats, features, howTo, related) are used
   when a tool provides them and derived from name/desc/tags/guide otherwise. */
(function () {
  "use strict";
  const CFG = window.FFT_CONFIG || {};
  const A = window.FFT_API || {};
  const H = window.FFT_HELP || {};
  const TOOLS = window.FFT_TOOLS || [];
  const esc = H.esc || (s => String(s == null ? "" : s).replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const pct = H.pct || (n => (n >= 0 ? "+" : "") + (+n).toFixed(2) + "%");
  const view = document.getElementById("view");
  const $ = id => document.getElementById(id);
  let refreshTimer = null;

  /* Reference homepage order for the 17 tools (ids as in tools.js). */
  const TOOL_ORDER = ["order-flow", "footprint", "volume-profile", "tpo",
    "sector-screener", "rsi-screener", "futures-screener", "trend-screener",
    "confluence-zones", "anchored-vwap", "fibonacci", "coin-report",
    "confluence-dashboard", "signals", "rsi-checker", "cipher-b", "position-size"];
  const orderedTools = () => {
    const byId = {}; TOOLS.forEach(t => { byId[t.id] = t; });
    const out = TOOL_ORDER.map(id => byId[id]).filter(Boolean);
    TOOLS.forEach(t => { if (!out.includes(t)) out.push(t); });
    return out;
  };
  /* Actually-related tools (tool.related overrides when provided). */
  const RELATED = {
    "order-flow": ["footprint", "volume-profile", "confluence-zones", "coin-report"],
    "footprint": ["order-flow", "volume-profile", "tpo", "confluence-zones"],
    "volume-profile": ["tpo", "confluence-zones", "anchored-vwap", "order-flow"],
    "tpo": ["volume-profile", "confluence-zones", "anchored-vwap", "footprint"],
    "sector-screener": ["trend-screener", "futures-screener", "rsi-screener", "confluence-dashboard"],
    "rsi-screener": ["rsi-checker", "cipher-b", "trend-screener", "futures-screener"],
    "futures-screener": ["sector-screener", "rsi-screener", "coin-report", "order-flow"],
    "trend-screener": ["sector-screener", "confluence-dashboard", "rsi-screener", "anchored-vwap"],
    "confluence-zones": ["volume-profile", "fibonacci", "anchored-vwap", "signals"],
    "anchored-vwap": ["volume-profile", "confluence-zones", "confluence-dashboard", "fibonacci"],
    "fibonacci": ["confluence-zones", "anchored-vwap", "volume-profile", "signals"],
    "coin-report": ["confluence-dashboard", "confluence-zones", "signals", "futures-screener"],
    "confluence-dashboard": ["coin-report", "trend-screener", "rsi-checker", "anchored-vwap"],
    "signals": ["confluence-zones", "coin-report", "position-size", "confluence-dashboard"],
    "rsi-checker": ["rsi-screener", "cipher-b", "confluence-dashboard", "coin-report"],
    "cipher-b": ["rsi-checker", "rsi-screener", "signals", "confluence-dashboard"],
    "position-size": ["signals", "confluence-zones", "coin-report", "confluence-dashboard"]
  };
  const TOOL_CATS = {
    "order-flow": "Order flow", "footprint": "Order flow",
    "volume-profile": "Levels", "tpo": "Levels", "confluence-zones": "Levels",
    "anchored-vwap": "Levels", "fibonacci": "Levels",
    "sector-screener": "Screeners", "rsi-screener": "Screeners",
    "futures-screener": "Screeners", "trend-screener": "Screeners",
    "coin-report": "Signals", "confluence-dashboard": "Signals",
    "signals": "Signals", "rsi-checker": "Signals", "cipher-b": "Signals",
    "position-size": "Risk"
  };
  const relatedTools = tool => {
    const ids = (Array.isArray(tool.related) && tool.related.length)
      ? tool.related : (RELATED[tool.id] || []);
    const byId = {}; TOOLS.forEach(t => { byId[t.id] = t; });
    const out = ids.map(id => byId[id]).filter(t => t && t.id !== tool.id);
    if (out.length < 4) { /* fall back to shared-tag neighbours, not first 4 */
      const tags = new Set(tool.tags || []);
      TOOLS.filter(t => t.id !== tool.id && !out.includes(t))
        .sort((a, b) => (b.tags || []).filter(x => tags.has(x)).length -
                        (a.tags || []).filter(x => tags.has(x)).length)
        .forEach(t => { if (out.length < 4) out.push(t); });
    }
    return out.slice(0, 4);
  };
  const coinsMapped = () => {
    const s = window.FFT_SECTORS;
    return Array.isArray(s) ? s.reduce((a, x) => a + ((x.coins || []).length), 0) : 0;
  };
  const sectorCount = () => Array.isArray(window.FFT_SECTORS) ? window.FFT_SECTORS.length : 25;
  const venues = () => (CFG.depthVenues && CFG.depthVenues.length) || 7;

  /* ---------- chrome: brand, footer, nav, modal ---------- */
  document.title = CFG.name + " — Crypto Order Flow Terminal";
  ["brand-name", "foot-brand", "foot-brand2"].forEach(id => { if ($(id)) $(id).textContent = CFG.name; });
  if ($("foot-mark")) $("foot-mark").textContent = CFG.shortName;
  if ($("foot-domain")) $("foot-domain").textContent = CFG.domain;
  if ($("year")) $("year").textContent = new Date().getFullYear();
  if ($("version-tag")) $("version-tag").textContent = "v" + (CFG.version || "4.0");
  if ($("foot-tools")) $("foot-tools").innerHTML =
    orderedTools().map(t => `<a href="#/tool/${t.id}">${esc(t.name)}</a>`).join("");
  if ($("modal-text")) $("modal-text").textContent =
    `Open an account with ${CFG.partnerName} using referral code ${CFG.referralCode}, then enter your exchange UID here. We never ask for your password, API keys or funds — only the UID.`;
  if ($("uid-label")) $("uid-label").textContent = CFG.partnerName + " UID";

  const session = () => { try { return JSON.parse(localStorage.getItem("fft_session") || "null"); } catch (e) { return null; } };
  const unlocked = () => localStorage.getItem("fft_unlocked") === "1" || !!session();
  const modal = $("unlock-modal");
  const openModal = mode => { if (mode) setAuthMode(mode); modal.classList.add("show");
    const em = $("email-input"); if (em) setTimeout(() => em.focus(), 60); };
  const closeModal = () => modal.classList.remove("show");
  $("modal-close").onclick = closeModal;
  if ($("modal-close-x")) $("modal-close-x").onclick = closeModal;
  modal.addEventListener("click", e => { if (e.target === modal) closeModal(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeModal(); closeMobileNav(); } });

  let authMode = "signup";
  function setAuthMode(m) {
    authMode = m;
    $("tab-signup").className = "btn small" + (m === "signup" ? "" : " ghost");
    $("tab-login").className = "btn small" + (m === "login" ? "" : " ghost");
    $("uid-submit").textContent = m === "signup" ? "Create account & unlock" : "Log in & unlock";
    $("modal-title").textContent = m === "signup" ? "Unlock all 17 tools — free" : "Welcome back";
  }
  $("tab-signup").onclick = () => setAuthMode("signup");
  $("tab-login").onclick = () => setAuthMode("login");

  const navCta = $("nav-cta"), navLogin = $("nav-login");
  const refreshNav = () => {
    const s = session();
    navCta.textContent = s ? ("Account: " + s.email.split("@")[0] + " (log out)") : "Get started";
    if (navLogin) navLogin.textContent = s ? "Log out" : (unlocked() ? "Unlocked ✓" : "Log in");
  };
  $("demo-unlock").onclick = () => {
    localStorage.setItem("fft_unlocked", "1"); closeModal(); refreshNav(); route();
  };
  $("uid-submit").onclick = () => {
    const email = $("email-input").value.trim().toLowerCase();
    const uid = $("uid-input").value.trim();
    const msg = $("modal-msg");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = "Please enter a valid email address."; return; }
    if (!/^[A-Za-z0-9-]{4,32}$/.test(uid)) { msg.textContent = "Please enter a valid " + CFG.partnerName + " UID (4–32 letters/numbers)."; return; }
    let users = {};
    try { users = JSON.parse(localStorage.getItem("fft_users") || "{}"); } catch (e) { users = {}; }
    if (authMode === "login") {
      if (!users[email]) { msg.textContent = "No account found for this email on this device — sign up first."; return; }
      if (users[email].uid !== uid) { msg.textContent = "That UID does not match this account."; return; }
    } else {
      if (users[email] && users[email].uid !== uid) { msg.textContent = "This email is already registered with a different UID — log in instead."; return; }
      users[email] = { uid, createdAt: users[email] ? users[email].createdAt : Date.now() };
      localStorage.setItem("fft_users", JSON.stringify(users));
    }
    localStorage.setItem("fft_session", JSON.stringify({ email, uid, ts: Date.now() }));
    localStorage.setItem("fft_unlocked", "1");
    localStorage.setItem("fft_uid", uid);
    msg.textContent = (authMode === "signup" ? "Account created" : "Logged in") +
      " — all 17 tools unlocked on this device. Note: partner UID verification is not active yet (placeholder referral program).";
    refreshNav();
    setTimeout(() => { closeModal(); route(); }, 800);
  };
  const logout = () => {
    localStorage.removeItem("fft_session"); localStorage.removeItem("fft_unlocked");
    refreshNav(); route();
  };
  navCta.onclick = () => {
    if (session()) return logout();
    if (unlocked()) { location.hash = "#/tool/order-flow"; return; }
    location.hash = "#/tool/sector-screener"; /* free tool: enter immediately */
  };
  if (navLogin) navLogin.onclick = () => { if (session()) return logout(); openModal("login"); };
  refreshNav();

  /* mobile hamburger */
  const navToggle = $("nav-toggle"), mobileNav = $("mobile-nav");
  function closeMobileNav() {
    if (!mobileNav) return;
    mobileNav.hidden = true;
    if (navToggle) { navToggle.setAttribute("aria-expanded", "false"); navToggle.setAttribute("aria-label", "Open menu"); }
  }
  if (navToggle && mobileNav) {
    navToggle.onclick = () => {
      const open = mobileNav.hidden;
      mobileNav.hidden = !open;
      navToggle.setAttribute("aria-expanded", String(open));
      navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    mobileNav.addEventListener("click", e => { if (e.target.closest("a")) closeMobileNav(); });
  }
  /* guide deep-links: remember to scroll to the guide on the tool page */
  document.addEventListener("click", e => {
    const g = e.target.closest && e.target.closest("[data-guide]");
    if (g) { try { sessionStorage.setItem("fft_scroll_guide", g.getAttribute("data-guide")); } catch (err) {} }
  });

  /* ---------- icons + cards ---------- */
  const ICONS = {
    "sector-screener": '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    "confluence-dashboard": '<circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
    "position-size": '<path d="M12 3v18M5 8l7-5 7 5M5 8l-2 6a3.5 3.5 0 0 0 6 0L7 8M19 8l-2 6a3.5 3.5 0 0 0 6 0l-2-6" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "order-flow": '<path d="M3 17l5-6 4 3 6-8 3 4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 21h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    "footprint": '<rect x="4" y="4" width="7" height="7" rx="1.5" fill="currentColor" opacity=".5"/><rect x="13" y="4" width="7" height="7" rx="1.5" fill="currentColor"/><rect x="4" y="13" width="7" height="7" rx="1.5" fill="currentColor"/><rect x="13" y="13" width="7" height="7" rx="1.5" fill="currentColor" opacity=".5"/>',
    "volume-profile": '<path d="M4 20h16M7 20v-6M11 20V6M15 20v-9M19 20v-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    "tpo": '<path d="M5 4h14M12 4v16M8 20h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
    "rsi-screener": '<path d="M3 14c3-8 6-8 9 0s6 8 9 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    "futures-screener": '<path d="M4 19L19 4M9 4h10v10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "trend-screener": '<path d="M3 18l6-7 4 4 8-10" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 5h6v6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
    "confluence-zones": '<path d="M3 7h18M3 12h18M3 17h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="7" y="10" width="10" height="4" rx="1" fill="currentColor" opacity=".45"/>',
    "anchored-vwap": '<path d="M12 3v10m0 0l-4-4m4 4l4-4M4 17c3 3 13 3 16 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "fibonacci": '<path d="M12 12m-9 0a9 9 0 1 1 9 9a6 6 0 1 0-6-6a3 3 0 1 1 3 3" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round"/>',
    "coin-report": '<rect x="6" y="3" width="12" height="18" rx="2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M9 9h6M9 13h6M9 17h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    "signals": '<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill="currentColor"/>',
    "rsi-checker": '<path d="M4 12h4l2-6 4 12 2-6h4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    "cipher-b": '<circle cx="8" cy="12" r="4.5" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="16" cy="12" r="4.5" stroke="currentColor" stroke-width="2" fill="none" opacity=".6"/>'
  };
  const icon = id => `<span class="icon"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ICONS["order-flow"]}</svg></span>`;
  const badge = t => `<span class="pill ${t.free ? "free" : "gated"}">${t.free ? "Free · no signup" : "Free account"}</span>`;
  const toolCard = (t, i, featured) => `<article class="card reveal${featured ? " featured" : ""}" data-cat="${esc(TOOL_CATS[t.id] || "Tools")}" data-free="${t.free ? "1" : "0"}" style="animation-delay:${Math.min(i || 0, 12) * 35}ms">
    <div class="card-top">${icon(t.id)}${badge(t)}</div>
    <h3>${esc(t.name)}</h3><p>${esc(t.desc || "")}</p>
    <div class="tags">${(t.tags || []).map(x => `<span class="tag">${esc(x)}</span>`).join("")}</div>
    <a class="open" href="#/tool/${t.id}">Open ${esc(t.name)} <span class="arr">→</span></a></article>`;

  /* ---------- homepage ---------- */
  function home() {
    const coins = coinsMapped(), sectors = sectorCount();
    const tools = orderedTools();
    const freeCount = tools.filter(t => t.free).length;
    view.innerHTML = `
    <div class="hero">
      <canvas class="hero-terrain" id="hero-terrain" aria-hidden="true"></canvas>
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="wrap hero-inner">
      <span class="pill eyebrow">17 tools · 3 without signup</span>
      <h1>Price shows the move.<span class="outline">Order flow</span><span class="orange">shows the hands.</span></h1>
      <p class="sub">Crypto trading terminal for order flow, in your browser. Explore
        <a href="#/tool/footprint">crypto footprint charts</a>, volume profiles and market-wide screeners.
        The <a href="#/tool/sector-screener">Sector Screener</a>, <a href="#/tool/confluence-dashboard">Confluence Dashboard</a>
        and <a href="#/tool/position-size">position size calculator</a> open with no account at all — the other 14 tools
        unlock free with a ${esc(CFG.partnerName)} account opened through our referral.</p>
      <div class="hero-cta">
        <a class="btn" href="#/tool/sector-screener">Enter the terminal →</a>
        <a class="btn ghost" href="#tools">Browse all 17 tools</a>
        <span class="hero-note">No install · no API keys · no card</span>
      </div>
      <div class="stats">
        <div class="stat"><b>${esc(CFG.partnerName)}</b><span>Official exchange partner</span></div>
        <div class="stat"><b data-count="${tools.length}">${tools.length}</b><span>Trading tools</span></div>
        <div class="stat"><b data-count="${venues()}">${venues()}</b><span>Exchanges</span></div>
        <div class="stat"><b id="stat-coins" data-count="${coins}">${coins ? coins.toLocaleString("en-US") : "—"}</b><span>Coins mapped</span></div>
        <div class="stat"><b>$0</b><span>Price</span></div>
      </div>
      <div class="live-panel reveal" aria-label="Live BTC order book">
        <div class="live-head">
          <span class="pair"><span class="live-dot" id="hero-live-dot"></span><span id="hero-pair">BTCUSDT · Perpetual</span>
            <span class="venue" id="hero-venue">connecting to public feed…</span>
            <span class="pill" id="hero-mode">Connecting…</span></span>
          <div class="hero-kpis" id="hero-kpis"></div>
        </div>
        <div class="live-grid">
          <div>
            <div class="chart-wrap"><canvas class="chart tall" id="hero-depth" role="img"
              aria-label="Depth terrain: each bar is a BTC price level, bar height is resting order size; green bids on the left, purple asks on the right"></canvas></div>
            <div class="depth-readout" id="hero-readout">Every bar is a price level — its height is the size resting there. Hover to inspect.</div>
            <div class="balance-bar" id="hero-balance" aria-label="Bid ask balance"></div>
          </div>
          <div class="ladder-box" aria-label="Order book ladder">
            <div class="ladder-head"><span>Price</span><span>Size · BTC</span></div>
            <div class="ladder-rows" id="hero-ladder"></div>
          </div>
        </div>
        <div class="ticker-strip" aria-label="Major coins ticker"><div class="ticker-track" id="hero-ticker"></div></div>
        <p class="small muted" style="margin-top:10px">Public exchange data, refreshed every 2.5 seconds — a picture of the book, not a forecast.
          <span id="hero-demo"></span></p>
      </div>
      <div style="height:30px"></div>
      </div>
    </div>

    <section id="tools"><div class="wrap">
      <span class="pill">The toolkit</span>
      <h2>Every tool a trader actually opens</h2>
      <p class="lead">Screeners to find the move, order flow to see who is behind it, and levels to know where it should stop.
        Three tools need no account; the rest unlock free with a partner-exchange UID.</p>
      <div class="filter-tabs" id="tool-filters" role="tablist" aria-label="Filter tools by category">
        ${["All tools", "Free · no signup", "Order flow", "Screeners", "Levels", "Signals", "Risk"]
          .map((c, i) => `<button role="tab" data-filter="${c}" class="${i === 0 ? "active" : ""}" aria-selected="${i === 0}">${c}</button>`).join("")}
      </div>
      <div class="grid tools-grid" id="tools-grid">${tools.map((t, i) => toolCard(t, i, false)).join("")}</div>
    </div></section>

    <section id="partner"><div class="wrap"><div class="panel partner">
      <span class="pill gated">Official exchange partner</span>
      <h2 class="partner-lockup">${esc(CFG.shortName)} <span class="x">×</span> ${esc(CFG.partnerName)}</h2>
      <p class="lead">Open your ${esc(CFG.partnerName)} account through our link with code <b>${esc(CFG.referralCode)}</b>,
        enter your ${esc(CFG.partnerName)} UID when you sign up here, and all 17 tools are yours — free, with no paid plan and no card.</p>
      <div class="steps three">
        <div class="card step"><div class="num">1</div><h3>Join ${esc(CFG.partnerName)} with our link + code</h3>
          <p>Use the referral link and enter code <b>${esc(CFG.referralCode)}</b> so the account is attached to ${esc(CFG.shortName)}.</p></div>
        <div class="card step"><div class="num">2</div><h3>Copy your UID</h3>
          <p>Your UID sits in your ${esc(CFG.partnerName)} profile. It is a public account number, not a password.</p></div>
        <div class="card step"><div class="num">3</div><h3>Unlock the terminal</h3>
          <p>Enter the UID at signup and every tool opens — checked in seconds, free.</p></div>
      </div>
      <p style="margin:20px 0 12px;display:flex;gap:12px;flex-wrap:wrap">
        <button class="btn" id="partner-unlock">Unlock with UID</button>
        <a class="btn ghost" href="#/tool/sector-screener">Or start with a free tool</a></p>
      <p class="small muted">${esc(CFG.shortName)} never asks for your exchange password, API keys or funds — only your UID.
        ${CFG.partnerIsPlaceholder ? "Partner name, referral link and code are placeholders in the site config until the referral program is finalized; UID verification is not active yet, and demo unlock is available in the signup dialog." : ""}</p>
    </div></div></section>

    <section id="order-flow"><div class="wrap">
      <span class="pill">Order flow</span>
      <h2>See where size is resting, not where a line guesses it is</h2>
      <p class="lead">The Order Flow tool merges depth from up to ${venues()} exchanges into one ladder and puts CVD, open interest,
        funding, liquidations and whale-sized prints on the same screen — so you read the auction instead of guessing it.</p>
      <div class="bullet-grid">
        ${[["Session volume profiles", "Daily, weekly and monthly profiles with the point of control, value area and naked POCs price has not revisited."],
           ["Bar Stats", "Volume, delta and delta % under every candle, so aggressive buying and selling are visible bar by bar."],
           ["CVD & divergence", "Cumulative volume delta tracked against price — when price rises but delta does not, someone is absorbing."],
           ["Liquidations", "Forced-close prints streamed live where the venue allows, so cascades are seen as they happen."],
           ["Whale prints", "Outsized trades summed per price and candle, flagged instead of buried in the tape."],
           [`${venues()}-exchange depth ladder`, "Spot and perpetual resting size merged level by level, with the venues that answered shown honestly."]]
          .map(x => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join("")}
      </div>
      <div class="mini-widget" aria-label="Live aggregated depth preview">
        <div class="mini-head"><b>BTCUSDT aggregated depth — live</b><span>Updated <span class="mini-clock" id="mini-depth-clock">—</span></span></div>
        <div class="mini-cols">
          <div class="ladder-box"><div class="ladder-head"><span>Asks</span><span>Size · BTC</span></div><div class="ladder-rows" id="mini-asks"></div></div>
          <div class="ladder-box"><div class="ladder-head"><span>Bids</span><span>Size · BTC</span></div><div class="ladder-rows" id="mini-bids"></div></div>
        </div>
        <p class="small muted" style="margin-top:10px" id="mini-depth-note">Querying venues from your browser…</p>
      </div>
      <p style="margin-top:18px"><a class="btn ghost small" href="#/tool/order-flow">Open Order Flow</a>
        <a class="btn ghost small" href="#/tool/footprint">Open Advanced Footprint Chart</a></p>
    </div></section>

    <section id="how"><div class="wrap">
      <span class="pill">How it works</span><h2>Four questions, asked in order</h2>
      <p class="lead">A setup earns attention only when it survives every step — and every step reads the same live data.</p>
      <div class="steps">
        <div class="card step"><div class="num">01</div><h3>Screen</h3>
          <p>Four screeners cut hundreds of pairs down to the few actually moving.</p>
          <div class="tags"><span class="tag">Sector</span><span class="tag">RSI</span><span class="tag">Futures</span><span class="tag">Trend</span></div></div>
        <div class="card step"><div class="num">02</div><h3>Read the flow</h3>
          <p>CVD, bar stats, walls, whale prints and liquidations show whether real size is behind the move.</p>
          <div class="tags"><span class="tag">Order Flow</span><span class="tag">Session VP</span><span class="tag">Bar Stats</span></div></div>
        <div class="card step"><div class="num">03</div><h3>Locate the level</h3>
          <p>Volume profile, TPO, VWAPs and Fibonacci stack into graded zones where price should react.</p>
          <div class="tags"><span class="tag">Confluence Zones</span><span class="tag">VP</span><span class="tag">TPO</span><span class="tag">VWAP</span></div></div>
        <div class="card step"><div class="num">04</div><h3>Size the risk</h3>
          <p>Turn the zone into entry, stop and targets, then size it so one loss stays one planned loss.</p>
          <div class="tags"><span class="tag">FFT Signals</span><span class="tag">Position Size</span></div></div>
      </div>
    </div></section>

    <section><div class="wrap">
      <span class="pill">Volume profile &amp; TPO</span>
      <h2>Support and resistance, drawn by traded volume</h2>
      <p class="lead">Volume profile shows where the market actually did business: the point of control, the 70% value area and the thin
        zones price travels through fast. The TPO chart adds time — initial balance, open type and day type — with a plain-English read.</p>
      <div class="bullet-grid">
        ${[["POC · VAH · VAL", "Developing and previous point of control and value-area edges, plus naked POCs still waiting to be revisited."],
           ["Market Profile sessions", "TPO letters per 30 minutes with initial balance and day-type classification, in plain language."],
           ["Anchored VWAPs", "Daily through yearly anchors with previous-period levels and distance from price."],
           ["Graded zones A–C", "Where profile, VWAP, Fibonacci, EMAs and structure stack, graded by how much agrees."],
           ["HVN / LVN", "High-volume nodes that act like shelves, low-volume nodes price crosses quickly."],
           ["Plain-English reads", "Every profile ships with a guide: what it shows, how to read it, where its limits are."]]
          .map(x => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join("")}
      </div>
      <div class="mini-widget" aria-label="Live 24h volume profile preview">
        <div class="mini-head"><b>BTCUSDT 24h volume profile — live</b><span id="mini-vp-note">loading…</span></div>
        <div class="chart-wrap"><canvas class="chart small" id="mini-vp" role="img" aria-label="24 hour volume profile bars by price with point of control"></canvas></div>
      </div>
      <p style="margin-top:18px"><a class="btn ghost small" href="#/tool/volume-profile">Explore Volume Profile</a>
        <a class="btn ghost small" href="#/tool/tpo">Explore TPO Chart</a></p>
    </div></section>

    <section id="verification"><div class="wrap">
      <span class="pill">Verified, not vibes</span>
      <h2>Numbers checked against raw exchange data</h2>
      <p class="lead">An indicator that is slightly off is worse than none at all. So the method is boring on purpose:
        published formulas, automated tests over the indicator maths, live-versus-closed reads labeled where repainting
        would mislead, and every approximation disclosed inside its own tool guide instead of dressed up.</p>
      <div class="verify-grid">
        <div class="card verify-card"><b class="big">Published formulas</b>
          <p>RSI, EMA, VWAP, WaveTrend and profiles follow their standard published definitions — no invented variants.</p></div>
        <div class="card verify-card"><b class="big">Automated tests</b>
          <p>Indicator, chart-geometry and sector maths are covered by test suites that run against the shipped code.</p></div>
        <div class="card verify-card"><b class="big">Labeled limits</b>
          <p>Where the browser-only build simplifies — a region-blocked venue, rebuilt footprint history — the tool says so plainly.</p></div>
        <div class="card verify-card"><b class="big">Public data only</b>
          <p>Every number traces to a public exchange endpoint shown in the tool. No keys, no custody, no order placement.</p></div>
      </div>
      <p class="small muted" style="margin-top:16px">Method: conventional EMA seeding · live and closed-candle reads distinguished where shown ·
        no repainting marks presented as history · demo data always labeled as demo.</p>
    </div></section>

    <section><div class="wrap">
      <span class="pill">Screeners</span>
      <h2>Scan the whole market in one table</h2>
      <p class="lead">The RSI Screener checks liquid perpetuals for overbought and oversold conditions across timeframes.
        The Futures Screener adds rolling change, funding and open interest. The Sector Screener — free, no signup —
        ranks ${sectors} sectors over ${coins ? coins.toLocaleString("en-US") + "+" : "hundreds of"} mapped coins so rotation is visible before it is obvious.</p>
      <div class="bullet-grid">
        ${[["Sector Screener", "Which narrative money is rotating into, ranked by rolling 1H / 4H / 24H change. Free · no signup.", "sector-screener"],
           ["RSI Screener", "Stretched momentum across liquid pairs, overbought and oversold in one sortable table.", "rsi-screener"],
           ["Futures Screener", "Funding, open interest, volume and rolling change for perpetuals — where leverage is crowded.", "futures-screener"]]
          .map(x => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p>
            <a class="open" href="#/tool/${x[2]}">Open ${x[0]} <span class="arr">→</span></a></div>`).join("")}
      </div>
    </div></section>

    <section><div class="wrap">
      <div class="mini-widget" aria-label="Live RSI snapshot">
        <div class="mini-head"><b>RSI snapshot — majors, 1H</b><span>Updated <span class="mini-clock" id="mini-rsi-clock">—</span></span></div>
        <div class="tablewrap"><table><thead><tr><th>Symbol</th><th>Last</th><th>24h</th><th>RSI 14 · 1H</th><th>Read</th></tr></thead>
        <tbody id="mini-rsi-body"><tr><td colspan="5" class="muted">Scanning…</td></tr></tbody></table></div>
      </div>
    </div></section>

    <section><div class="wrap">
      <span class="pill">Why one terminal</span><h2>Stop trading with eight tabs open</h2>
      <div class="cols compare">
        <div class="panel"><h3>The usual setup</h3><ul>
          <li>A screener in one tab, an order book in another, charts in a third</li>
          <li>Checking RSI, VWAP and volume by hand before every entry</li>
          <li>Indicators that quietly disagree with the exchange's own candles</li>
          <li>Paying for order-flow and volume-profile tools separately</li></ul></div>
        <div class="panel good"><h3>With ${esc(CFG.name)}</h3><ul>
          <li><b>One login</b> for 17 tools that share the same live data</li>
          <li><b>One score</b> per symbol from the Confluence Dashboard</li>
          <li><b>Honest maths</b>, with approximations labeled in every guide</li>
          <li><b>Free</b>: no card, no trial, no install</li></ul></div>
      </div>
    </div></section>

    <section id="guides"><div class="wrap">
      <span class="pill">Guides</span><h2>Learn to read the market, tested on real data</h2>
      <p class="lead">Plain-English guides that ship inside the tools they explain — footprints, order flow, Market Profile,
        funding and sizing — each with what to look at first and where the method breaks.</p>
      <div class="grid guides-grid">
        ${[["How to read a footprint chart", "Bid × ask at every price: absorption, stacked imbalances, and why green means buying and purple means selling.", "footprint"],
           ["Order flow, delta & absorption", "CVD, bar stats and whale prints — telling aggressive flow from resting size.", "order-flow"],
           ["Volume Profile vs Market Profile", "POC and value area by volume, TPO letters by time, and when each one lies to you.", "volume-profile"],
           ["Funding rates & open interest", "Who pays to hold leverage, and what crowded positioning looks like before it unwinds.", "futures-screener"],
           ["Crypto sector rotation", "Ranking narratives by rolling change so you follow money, not headlines.", "sector-screener"],
           ["How to calculate position size", "Portfolio, risk % and stop distance — the arithmetic that keeps one loss at one planned loss.", "position-size"]]
          .map((x, gi) => `<article class="card"><div class="guide-visual"><canvas data-guide-art="${gi}" aria-hidden="true"></canvas></div><span class="pill">Guide</span><h3>${x[0]}</h3><p>${x[1]}</p>
            <a class="open" href="#/tool/${x[2]}" data-guide="${x[2]}">Read the guide <span class="arr">→</span></a></article>`).join("")}
      </div>
    </div></section>

    <section id="faq"><div class="wrap faq">
      <span class="pill">FAQ</span><h2>Questions traders ask first</h2><div style="height:14px"></div>
      ${[
        [`What is ${CFG.name}?`, "A browser-based crypto trading terminal with 17 tools: order flow, an advanced footprint chart, volume profile, TPO, sector / RSI / futures / trend screeners, confluence zones, anchored VWAP, Fibonacci levels, a coin report, a confluence dashboard, structured trade ideas, RSI and Cipher B checkers, and a position size calculator. Nothing to install."],
        ["Is it free?", `Yes. The Sector Screener, Confluence Dashboard and Position Size Calculator open with no signup. The other 14 tools need a free account via our ${CFG.partnerName} referral (code ${CFG.referralCode}) and your UID. No paid plan, no card, no trial.`],
        ["What is crypto order flow, and what does the tool show?", "Order flow separates aggressive market orders from resting limit orders. The Order Flow tool shows cumulative volume delta (CVD), bar stats per candle, session volume profiles, whale-sized prints, liquidations, funding, open interest and a depth ladder aggregated across venues — who is pushing, and where size is waiting."],
        ["Which exchanges does the data come from?", `The aggregated depth ladder queries ${venues()} venues (${(CFG.depthVenues || []).join(", ")}) from your browser and shows which ones answered; candles and screeners use public Binance/OKX-style endpoints with automatic fallback. Venues that are region-blocked or offline are shown as unavailable rather than silently faked, and if no live feed is reachable the tools show clearly-labeled demo data.`],
        ["How accurate are the numbers?", "The method: standard published formulas, automated tests over the indicator maths, live-versus-closed reads labeled where repainting would mislead, and approximations disclosed inside each tool's guide. Where a browser-only calculation simplifies, the tool says so instead of presenting it as exact."],
        ["Does it place trades or need API keys?", "No. Every tool reads public market data only. Nothing places orders, nothing connects to your exchange account, and signup asks only for a UID — never a password, API key or funds."],
        ["What is a TPO chart?", "A TPO (Market Profile) chart prints a letter for each 30-minute period at every price traded. The fat middle is where the market accepted price; the point of control, value area, initial balance and day type describe whether the session is balancing or trending."],
        ["Is this financial advice or a signal service?", "No. It is educational analytics and decision support. Scores, levels and trade ideas are not recommendations to buy or sell. Crypto and leveraged trading carry a high risk of loss, including loss of your entire capital; decisions stay with you."]
      ].map(([q, a], i) => `<details${i === 0 ? " open" : ""}><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}
      <p class="small muted">* Aggregated depth queries ${venues()} venues from your browser; region-blocked or offline venues appear as unavailable inside the Order Flow tool.</p>
    </div></section>

    <section><div class="wrap"><div class="final-cta">
      <span class="pill free">Ready when the market is</span>
      <h2>Read the market the way size reads it</h2>
      <p class="lead">Create a free account to unlock all 17 tools — or start right now with a tool that needs no signup.</p>
      <div class="hero-cta">
        <button class="btn" id="final-unlock">Create free account</button>
        <a class="btn ghost" href="#/tool/confluence-dashboard">Try a free tool →</a>
      </div>
    </div></div></section>
    <div style="height:26px"></div>`;
    $("partner-unlock").onclick = () => openModal("signup");
    $("final-unlock").onclick = () => openModal("signup");
    const filters = $("tool-filters");
    if (filters) filters.addEventListener("click", e => {
      const btn = e.target.closest("button[data-filter]"); if (!btn) return;
      filters.querySelectorAll("button").forEach(b => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-selected", String(b === btn));
      });
      const f = btn.getAttribute("data-filter");
      document.querySelectorAll("#tools-grid .card").forEach(card => {
        card.hidden = !(f === "All tools" ||
          (f === "Free · no signup" ? card.dataset.free === "1" : card.dataset.cat === f));
      });
    });
    countUpStats();
    drawTerrain();
    drawGuideArt();
    heroDepthInit();
    miniWidgetsInit();
    refreshTimer = setInterval(() => { if (!document.hidden) heroDepthTick(); }, 2500);
  }

  /* ---------- hero depth terrain ----------
     Own renderer (not charts.js) so the flagship visual never looks broken:
     live depth when reachable, coherent labeled demo depth otherwise,
     wall bars capped for scale (hover shows exact size), price + size axes. */
  const hero = { bids: [], asks: [], last: 0, change: null, demo: true, hover: -1, busy: false, tick: 0,
    venue: "", funding: null, oi: null, vol24: null, stale: false, tickerAt: 0 };
  const fmtPx = n => (+n).toLocaleString("en-US",
    { minimumFractionDigits: n >= 100 ? 1 : 2, maximumFractionDigits: n >= 100 ? 1 : n >= 1 ? 2 : 6 });
  const fmtUsd = n => !isFinite(+n) || !+n ? "—" :
    Math.abs(n) >= 1e9 ? "$" + (n / 1e9).toFixed(2) + "B" :
    Math.abs(n) >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" :
    "$" + Math.round(n).toLocaleString("en-US");
  const fmtQty = n => n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2);

  function demoDepth(base) {
    /* Coherent labeled demo book (only when no live venue answers):
       deterministic shape, no fake per-refresh jitter. */
    hero.tick++;
    let seed = 987654321;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const mk = side => {
      const out = [];
      for (let i = 1; i <= 50; i++) {
        const decay = Math.exp(-i / 26);
        const wall = (i === 9 || i === 18 || i === 31 || i === 42) ? 1.9 : 1;
        const qty = Math.max(0.12, (1.15 + 3.4 * decay) * (0.55 + rnd() * 0.9) * wall);
        out.push([base * (1 + side * i * 0.00035), qty]);
      }
      return out;
    };
    return { bids: mk(-1), asks: mk(1) };
  }
  function cleanSide(rows, desc) {
    const out = (rows || []).map(r => [+r[0], +r[1]])
      .filter(r => isFinite(r[0]) && isFinite(r[1]) && r[0] > 0 && r[1] > 0)
      .sort((a, b) => desc ? b[0] - a[0] : a[0] - b[0]);
    return out.slice(0, 50);
  }
  async function heroDepthTick() {
    const cv = $("hero-depth");
    if (!cv || hero.busy) return;
    hero.busy = true;
    try {
      const sym = CFG.defaultSymbol || "BTCUSDT";
      let feed = null;
      if (A.heroFeed) { try { feed = await A.heroFeed(sym); } catch (e) {} }
      if (feed && feed.bids && feed.bids.length >= 8 && feed.asks && feed.asks.length >= 8) {
        hero.bids = cleanSide(feed.bids, true);
        hero.asks = cleanSide(feed.asks, false);
        hero.demo = !!feed.demo;
        hero.stale = !!feed.stale;
        hero.venue = feed.venue || "";
        hero.last = +feed.lastPrice || (hero.bids[0][0] + hero.asks[0][0]) / 2;
        hero.change = isFinite(+feed.priceChangePercent) ? +feed.priceChangePercent : hero.change;
        hero.funding = isFinite(+feed.fundingRate) ? +feed.fundingRate : null;
        hero.oi = isFinite(+feed.openInterest) && +feed.openInterest ? +feed.openInterest : null;
        hero.vol24 = isFinite(+feed.volume24h) && +feed.volume24h ? +feed.volume24h : null;
      } else {
        /* Fallback: depth + ticker in parallel, first paint never waits
           on a slow second call. */
        const [depth, ticker] = await Promise.all([
          A.depth ? A.depth(sym, 50).catch(() => null) : null,
          A.ticker24 ? A.ticker24(sym).catch(() => null) : null
        ]);
        const bids = cleanSide(depth && depth.bids, true);
        const asks = cleanSide(depth && depth.asks, false);
        const apiDemo = A.isDemo ? !!A.isDemo() : false;
        const last = ticker && +ticker.lastPrice > 0 ? +ticker.lastPrice : 0;
        if (bids.length >= 8 && asks.length >= 8 && !apiDemo) {
          hero.bids = bids; hero.asks = asks; hero.demo = false; hero.stale = false;
          hero.venue = (depth && depth.source) || "";
          hero.last = last || (bids[0][0] + asks[0][0]) / 2;
        } else if (!hero.bids.length) {
          const base = last || hero.last || (A.BASE && A.BASE[sym]) || 97400;
          const d = demoDepth(base);
          hero.bids = d.bids; hero.asks = d.asks; hero.demo = true; hero.last = base;
        }
        hero.change = ticker && isFinite(+ticker.priceChangePercent) ? +ticker.priceChangePercent : hero.change;
      }
    } catch (e) {
      if (!hero.bids.length) { const d = demoDepth(hero.last || 97400); hero.bids = d.bids; hero.asks = d.asks; hero.demo = true; }
    } finally {
      hero.busy = false;
      drawHeroDepth(); updateHeroKpis(); renderLadder(); maybeTicker();
    }
  }
  function updateHeroKpis() {
    const kpis = $("hero-kpis"); if (!kpis) return;
    const bidQty = hero.bids.reduce((a, r) => a + r[1], 0);
    const askQty = hero.asks.reduce((a, r) => a + r[1], 0);
    const spread = hero.bids.length && hero.asks.length ? hero.asks[0][0] - hero.bids[0][0] : 0;
    const bidPct = bidQty + askQty > 0 ? Math.round(bidQty / (bidQty + askQty) * 100) : 50;
    kpis.innerHTML =
      `<span>Last price<b class="big-price">${hero.last ? fmtPx(hero.last) : "—"}</b></span>` +
      `<span>24h change<b class="${hero.change == null ? "" : hero.change >= 0 ? "pos" : "neg"}">${hero.change == null ? "—" : pct(hero.change)}</b></span>` +
      `<span>Funding<b>${hero.funding == null ? "—" : (hero.funding * 100).toFixed(4) + "%"}</b></span>` +
      `<span>Open interest<b>${fmtUsd(hero.oi)}</b></span>` +
      `<span>24h volume<b>${fmtUsd(hero.vol24)}</b></span>` +
      `<span>Spread<b>${spread ? spread.toFixed(spread < 1 ? 2 : 1) : "—"}</b></span>` +
      `<span>Bid / ask depth<b><span class="pos">${bidPct}%</span> / <span class="sell">${100 - bidPct}%</span></b></span>`;
    const bal = $("hero-balance");
    if (bal) bal.innerHTML =
      `<div class="bb-bids" style="width:${bidPct}%">Bids ${bidPct}%</div>` +
      `<div class="bb-mid">Top ${Math.max(hero.bids.length, hero.asks.length)} levels</div>` +
      `<div class="bb-asks">Asks ${100 - bidPct}%</div>`;
    const mode = $("hero-mode"), dot = $("hero-live-dot"), demo = $("hero-demo"), venue = $("hero-venue");
    if (mode) { mode.textContent = hero.demo ? "Demo depth" : hero.stale ? "Live · reconnecting" : "Live";
      mode.className = "pill " + (hero.demo ? "gated" : "free"); }
    if (dot) dot.className = "live-dot" + (hero.demo ? " demo" : "");
    if (venue) venue.textContent = hero.demo
      ? "demo depth · live feed unreachable from this browser"
      : `${hero.venue ? hero.venue + " · " : ""}public API · refreshes every 2.5s`;
    if (demo) demo.textContent = hero.demo
      ? "Live feed unreachable from this browser, so this is coherent demo depth — labeled, never passed off as live."
      : "";
  }
  function ladderRows(rows, side, n) {
    const slice = rows.slice(0, n || 6);
    const max = Math.max(...slice.map(r => Math.log1p(r[1])), 0.01);
    return slice.map(r =>
      `<div class="ladder-row ${side}"><i style="width:${Math.round(Math.log1p(r[1]) / max * 100)}%"></i>` +
      `<span class="lp">${fmtPx(r[0])}</span><span class="lq">${fmtQty(r[1])}</span></div>`).join("");
  }
  function renderLadder() {
    const el = $("hero-ladder"); if (!el || !hero.bids.length) return;
    const spread = hero.asks.length && hero.bids.length ? hero.asks[0][0] - hero.bids[0][0] : 0;
    el.innerHTML =
      ladderRows(hero.asks.slice(0, 6).reverse(), "ask", 6) +
      `<div class="ladder-mid"><span>Mid <b>${hero.last ? fmtPx(hero.last) : "—"}</b></span><span>Spread ${spread ? spread.toFixed(spread < 1 ? 2 : 1) : "—"}</span></div>` +
      ladderRows(hero.bids, "bid", 6);
  }
  async function maybeTicker() {
    const el = $("hero-ticker"); if (!el) return;
    if (Date.now() - hero.tickerAt < 10000 && el.children.length) return;
    hero.tickerAt = Date.now();
    const syms = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT",
      "DOGEUSDT", "ADAUSDT", "LINKUSDT", "AVAXUSDT", "SUIUSDT"];
    let rows = null;
    if (A.tickerStrip) { try { rows = await A.tickerStrip(syms); } catch (e) {} }
    if (!rows || !rows.length) {
      if (A.allTickers24) {
        try {
          const all = await A.allTickers24();
          const by = {}; (all || []).forEach(t => { by[t.symbol] = t; });
          rows = syms.map(x => by[x]).filter(Boolean)
            .map(t => ({ symbol: t.symbol, lastPrice: t.lastPrice, priceChangePercent: t.priceChangePercent }));
        } catch (e) {}
      }
    }
    if (!rows || !rows.length) return;
    const item = t => {
      const ch = +t.priceChangePercent;
      return `<span class="tk"><b>${esc(String(t.symbol).replace(/USDT$/, ""))}</b>` +
        `<span>${fmtPx(+t.lastPrice)}</span>` +
        `<span class="${ch >= 0 ? "pos" : "neg"}">${isFinite(ch) ? pct(ch) : ""}</span></span>`;
    };
    const html = rows.map(item).join("");
    el.innerHTML = html + html; /* duplicated for the marquee loop */
  }
  function countUpStats() {
    document.querySelectorAll(".stats [data-count]").forEach(el => {
      const target = +el.getAttribute("data-count");
      if (!target || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const t0 = performance.now(), dur = 1100;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))).toLocaleString("en-US");
        if (k < 1 && document.body.contains(el)) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  /* Decorative full-bleed voxel terrain behind the hero (not market data):
     isometric blocks, teal/cyan/blue in front rising to orange/peach/grey
     towers at the back, anchored to the hero's bottom and side edges. */
  function drawTerrain() {
    const cv = $("hero-terrain"); if (!cv) return;
    const draw = () => {
      const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const ctx = cv.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      let seed = 20270102;
      const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      const cols = Math.max(28, Math.round(w / 34));
      const rowsN = 15;
      const bw = w / cols, bh = bw * 0.52;
      const baseY = h + bh * 2;
      const front = ["#14b8a6", "#06b6d4", "#0ea5e9", "#2563eb", "#2dd4bf", "#0891b2"];
      const back = ["#9a3412", "#c2410c", "#ea580c", "#f59e0b", "#78716c", "#a8a29e"];
      for (let r = rowsN - 1; r >= 0; r--) {
        const depthK = r / (rowsN - 1); /* 1 = back */
        for (let c = 0; c < cols; c++) {
          const edge = Math.min(c, cols - 1 - c) / (cols / 2); /* 0 at sides */
          const ridge = Math.pow(1 - edge, 1.6) * 0.55 + depthK * 0.75;
          const noise = Math.sin(c * 0.55 + r * 1.7) * 0.16 + Math.sin(c * 0.13 - r * 0.6) * 0.22 + rnd() * 0.3;
          const tower = Math.max(0.22, ridge + noise) * (0.45 + depthK * 1.35);
          const height = tower * h * 0.4;
          const x = c * bw + (r % 2) * bw * 0.5 - bw * 0.5;
          const yBase = baseY - r * bh * 0.92;
          const yTop = yBase - height;
          const dx = bw * 0.42, dy = bh * 0.5;
          const pal = depthK > 0.66 ? back : front;
          const col = pal[Math.floor(rnd() * pal.length)];
          const alpha = 0.38 + depthK * 0.45;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = col;
          ctx.fillRect(x, yTop, bw - 1, yBase - yTop); /* front face */
          ctx.globalAlpha = Math.min(1, alpha + 0.22);
          ctx.beginPath(); /* top face */
          ctx.moveTo(x, yTop); ctx.lineTo(x + dx, yTop - dy);
          ctx.lineTo(x + bw - 1 + dx, yTop - dy); ctx.lineTo(x + bw - 1, yTop);
          ctx.closePath(); ctx.fill();
          ctx.globalAlpha = alpha * 0.72;
          ctx.beginPath(); /* side face */
          ctx.moveTo(x + bw - 1, yTop); ctx.lineTo(x + bw - 1 + dx, yTop - dy);
          ctx.lineTo(x + bw - 1 + dx, yBase - dy); ctx.lineTo(x + bw - 1, yBase);
          ctx.closePath(); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };
    draw();
    let rt = null;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(draw, 180); });
  }
  function drawGuideArt() {
    document.querySelectorAll("canvas[data-guide-art]").forEach(cv => {
      const seedBase = 7000 + (+cv.getAttribute("data-guide-art") || 0) * 131;
      const draw = () => {
        const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
        const ctx = cv.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        let seed = seedBase;
        const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
        const n = 26, bw = w / n;
        let price = 0.55;
        for (let i = 0; i < n; i++) {
          const open = price;
          price = Math.max(0.12, Math.min(0.9, price + (rnd() - 0.46) * 0.16));
          const hi = Math.max(open, price) + rnd() * 0.07;
          const lo = Math.min(open, price) - rnd() * 0.07;
          const up = price >= open;
          ctx.strokeStyle = up ? "rgba(22,199,132,.85)" : "rgba(246,70,93,.85)";
          ctx.fillStyle = ctx.strokeStyle;
          const x = i * bw + bw * 0.22, cw = Math.max(2, bw * 0.56);
          ctx.beginPath(); ctx.moveTo(x + cw / 2, h * (1 - hi)); ctx.lineTo(x + cw / 2, h * (1 - lo)); ctx.stroke();
          ctx.fillRect(x, h * (1 - Math.max(open, price)), cw, Math.max(2, h * Math.abs(price - open)));
          ctx.globalAlpha = 0.35;
          ctx.fillRect(x, h - h * (0.08 + rnd() * 0.2), cw, h * (0.08 + rnd() * 0.2));
          ctx.globalAlpha = 1;
        }
      };
      draw();
    });
  }
  /* Live mini-widgets inside homepage feature sections. Each polls on its
     own clock while the homepage is mounted; timers die with the view. */
  function miniWidgetsInit() {
    const clock = () => new Date().toLocaleTimeString("en-GB");
    const depthTick = async () => {
      const asksEl = $("mini-asks"), bidsEl = $("mini-bids");
      if (!asksEl || !bidsEl) return;
      let res = null;
      const X = window.FFT_EXCHANGES;
      if (X && X.aggregatedDepth) { try { res = await X.aggregatedDepth("BTCUSDT"); } catch (e) {} }
      if ((!res || !res.bids || !res.bids.length) && hero.bids.length) {
        res = { bids: hero.bids, asks: hero.asks, venues: hero.venue ? [hero.venue] : [] };
      }
      if (!res || !res.bids || !res.bids.length) return;
      const bids = cleanSide(res.bids, true), asks = cleanSide(res.asks, false);
      asksEl.innerHTML = ladderRows(asks.slice(0, 8).reverse(), "ask", 8);
      bidsEl.innerHTML = ladderRows(bids, "bid", 8);
      const note = $("mini-depth-note"), clk = $("mini-depth-clock");
      const inc = res.includedVenues || res.venues || [];
      const stale = res.staleVenues || [];
      if (note) note.textContent = inc.length && !inc.includes("demo")
        ? `Merged from ${inc.join(", ")}${stale.length ? " · holding last book for " + stale.join(", ") : ""} — the same ladder the Order Flow tool trades from.`
        : inc.includes("demo")
          ? "Live venues unreachable from this browser — showing labeled demo depth, same ladder the Order Flow tool uses."
        : "Same aggregated ladder the Order Flow tool trades from.";
      if (clk) clk.textContent = clock();
    };
    const vpTick = async () => {
      const cv = $("mini-vp"); if (!cv || !A.klines) return;
      try {
        const candles = await A.klines("BTCUSDT", "15m", 96);
        if (!candles || candles.length < 10) return;
        const lo = Math.min(...candles.map(c => c.low)), hi = Math.max(...candles.map(c => c.high));
        const bins = 28, vol = new Array(bins).fill(0);
        candles.forEach(c => {
          const i = Math.min(bins - 1, Math.max(0, Math.floor((c.close - lo) / (hi - lo || 1) * bins)));
          vol[i] += c.volume || 0;
        });
        const poc = vol.indexOf(Math.max(...vol));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
        cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
        const ctx = cv.getContext("2d");
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        const max = Math.max(...vol) || 1, bh = (h - 26) / bins;
        for (let i = 0; i < bins; i++) {
          const y = 6 + (bins - 1 - i) * bh;
          const bw = (w - 150) * Math.sqrt(vol[i] / max);
          ctx.fillStyle = i === poc ? "#ff6a00" : "rgba(20,184,166,.75)";
          ctx.fillRect(64, y + 1, Math.max(2, bw), Math.max(2, bh - 2));
          if (i % 7 === 0 || i === poc) {
            ctx.fillStyle = i === poc ? "#ff8a2a" : "#7c8594";
            ctx.font = '11px "JetBrains Mono",monospace'; ctx.textAlign = "right";
            ctx.fillText(fmtPx(lo + (hi - lo) * i / bins), 58, y + bh - 2);
            if (i === poc) { ctx.textAlign = "left"; ctx.fillText("POC", 70 + bw, y + bh - 2); }
          }
        }
        const note = $("mini-vp-note");
        if (note) note.textContent = "POC " + fmtPx(lo + (hi - lo) * poc / bins) + " · updated " + clock();
      } catch (e) {}
    };
    const rsiTick = async () => {
      const body = $("mini-rsi-body"); if (!body || !A.klines) return;
      const syms = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT"];
      try {
        const rows = await Promise.all(syms.map(async sym => {
          const [candles, ticker] = await Promise.all([
            A.klines(sym, "1h", 120).catch(() => null),
            A.ticker24 ? A.ticker24(sym).catch(() => null) : null
          ]);
          let rsi = null;
          const IND = window.FFT_IND;
          if (candles && candles.length > 30 && IND && IND.rsi) {
            const series = IND.rsi(candles.map(c => c.close), 14);
            const last = IND.lastValue ? IND.lastValue(series)
              : (Array.isArray(series) ? series[series.length - 1] : series);
            if (isFinite(last)) rsi = last;
          }
          return { sym, last: ticker ? +ticker.lastPrice : (candles && candles.length ? candles[candles.length - 1].close : 0),
            ch: ticker ? +ticker.priceChangePercent : null, rsi };
        }));
        body.innerHTML = rows.map(r => `<tr><td><b>${esc(r.sym.replace(/USDT$/, ""))}</b></td>` +
          `<td>${r.last ? fmtPx(r.last) : "—"}</td>` +
          `<td class="${r.ch == null ? "" : r.ch >= 0 ? "pos" : "neg"}">${r.ch == null ? "—" : pct(r.ch)}</td>` +
          `<td>${r.rsi == null ? "—" : r.rsi.toFixed(1)}</td>` +
          `<td>${r.rsi == null ? "—" : r.rsi >= 70 ? '<span class="neg">Overbought</span>' : r.rsi <= 30 ? '<span class="pos">Oversold</span>' : "Neutral"}</td></tr>`).join("");
        const clk = $("mini-rsi-clock"); if (clk) clk.textContent = clock();
      } catch (e) {}
    };
    depthTick(); vpTick(); rsiTick();
    const timers = [
      setInterval(() => { if (!document.hidden && $("mini-asks")) depthTick(); }, 5000),
      setInterval(() => { if (!document.hidden && $("mini-vp")) vpTick(); }, 60000),
      setInterval(() => { if (!document.hidden && $("mini-rsi-body")) rsiTick(); }, 60000)
    ];
    const kill = setInterval(() => {
      if (!$("mini-asks") && !$("mini-vp") && !$("mini-rsi-body")) {
        timers.forEach(clearInterval); clearInterval(kill);
      }
    }, 4000);
  }
  function drawHeroDepth() {
    const cv = $("hero-depth"); if (!cv || !hero.bids.length) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const mobile = w < 560;
    const per = mobile ? 25 : 50;
    const bids = hero.bids.slice(0, per), asks = hero.asks.slice(0, per);
    const rows = bids.slice().reverse().map(r => ({ p: r[0], q: r[1], side: "bid" }))
      .concat(asks.map(r => ({ p: r[0], q: r[1], side: "ask" })));
    const plot = { x: 46, y: 26, w: w - 46 - 16, h: h - 26 - 34 };
    /* Log scale: resting size spans orders of magnitude; a linear axis
       left the panel empty except 2-3 wall spikes (v4 defect). */
    const sorted = rows.map(r => r.q).sort((a, b) => a - b);
    const cap = sorted[sorted.length - 1] || 0.01;
    const logMax = Math.log1p(cap * 1.15);
    const yMax = cap * 1.15;
    ctx.font = '11px "JetBrains Mono",ui-monospace,monospace';
    for (let i = 0; i <= 4; i++) {
      const v = Math.expm1(logMax * i / 4), yy = plot.y + plot.h - plot.h * i / 4;
      ctx.strokeStyle = "rgba(43,64,102,.45)"; ctx.beginPath();
      ctx.moveTo(plot.x, yy + 0.5); ctx.lineTo(plot.x + plot.w, yy + 0.5); ctx.stroke();
      ctx.fillStyle = "#8598b8"; ctx.textAlign = "right";
      ctx.fillText(fmtQty(v), plot.x - 7, yy + 3.5);
    }
    ctx.textAlign = "left"; ctx.fillStyle = "#8598b8";
    ctx.fillText("BTC resting", plot.x, 15);
    const slot = plot.w / rows.length;
    const midX = plot.x + slot * bids.length;
    rows.forEach((r, i) => {
      const capped = false;
      const bh = Math.max(3, plot.h * Math.log1p(r.q) / logMax);
      const x = plot.x + slot * i, y = plot.y + plot.h - bh;
      const bw = Math.max(1.5, slot - 1.6);
      const dx = Math.min(5, slot * 0.45), dy = 5;
      const buy = r.side === "bid";
      const front = buy ? "rgba(22,199,132,.82)" : "rgba(168,85,247,.82)";
      const top = buy ? "rgba(62,230,168,.95)" : "rgba(192,132,252,.95)";
      const side = buy ? "rgba(13,120,80,.85)" : "rgba(110,50,180,.85)";
      ctx.fillStyle = side; /* side face */
      ctx.beginPath(); ctx.moveTo(x + bw, y); ctx.lineTo(x + bw + dx, y - dy);
      ctx.lineTo(x + bw + dx, plot.y + plot.h - dy); ctx.lineTo(x + bw, plot.y + plot.h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = i === hero.hover ? "#eef3fb" : front;
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = top; /* top face */
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y - dy);
      ctx.lineTo(x + bw + dx, y - dy); ctx.lineTo(x + bw, y); ctx.closePath(); ctx.fill();
      if (capped) { ctx.fillStyle = "#f5b544"; ctx.fillRect(x, y - dy - 3, bw, 2); }
    });
    /* mid line + last-price tag */
    ctx.strokeStyle = "rgba(238,243,251,.55)"; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(midX, plot.y - 6); ctx.lineTo(midX, plot.y + plot.h); ctx.stroke();
    ctx.setLineDash([]);
    if (hero.last) {
      const label = fmtPx(hero.last);
      ctx.font = '700 11.5px "JetBrains Mono",ui-monospace,monospace';
      const tw = ctx.measureText(label).width + 14;
      const tx = Math.max(plot.x, Math.min(midX - tw / 2, plot.x + plot.w - tw));
      ctx.fillStyle = "#ff6a00";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(tx, 2, tw, 19, 6); else ctx.rect(tx, 2, tw, 19);
      ctx.fill();
      ctx.fillStyle = "#140a02"; ctx.textAlign = "center";
      ctx.fillText(label, tx + tw / 2, 15.5); ctx.textAlign = "left";
    }
    /* price axis: 5 ticks across the book */
    ctx.font = '11px "JetBrains Mono",ui-monospace,monospace'; ctx.fillStyle = "#8598b8";
    const pMin = rows[0].p, pMax = rows[rows.length - 1].p;
    for (let i = 0; i <= 4; i++) {
      const px = plot.x + plot.w * i / 4;
      const price = pMin + (pMax - pMin) * i / 4;
      ctx.textAlign = i === 0 ? "left" : i === 4 ? "right" : "center";
      ctx.fillText(fmtPx(price), px, plot.y + plot.h + 20);
    }
    ctx.textAlign = "left";
    cv._rows = rows; cv._plot = plot;
  }
  function heroDepthInit() {
    const cv = $("hero-depth"); if (!cv) return;
    hero.hover = -1;
    const inspect = clientX => {
      const rows = cv._rows, plot = cv._plot; if (!rows || !plot) return;
      const rect = cv.getBoundingClientRect();
      const slot = plot.w / rows.length;
      const idx = Math.floor((clientX - rect.left - plot.x) / slot);
      hero.hover = idx >= 0 && idx < rows.length ? idx : -1;
      const read = $("hero-readout");
      if (read && hero.hover >= 0) {
        const r = rows[hero.hover];
        const cum = rows.filter(x => x.side === r.side &&
          (r.side === "bid" ? x.p >= r.p : x.p <= r.p)).reduce((a, x) => a + x.q, 0);
        read.innerHTML = `<b class="${r.side === "bid" ? "pos" : "sell"}">${r.side === "bid" ? "Bid" : "Ask"}</b> ` +
          `at <b>${fmtPx(r.p)}</b> · resting <b>${fmtQty(r.q)} BTC</b> · cumulative to here <b>${fmtQty(cum)} BTC</b>` +
          (hero.demo ? " · demo depth" : " · live");
      }
      drawHeroDepth();
    };
    cv.addEventListener("mousemove", e => inspect(e.clientX));
    cv.addEventListener("touchstart", e => { if (e.touches[0]) inspect(e.touches[0].clientX); }, { passive: true });
    cv.addEventListener("mouseleave", () => { hero.hover = -1; drawHeroDepth(); });
    if (window.FFT_CHARTS && window.FFT_CHARTS.onResize) window.FFT_CHARTS.onResize(cv, drawHeroDepth);
    else window.addEventListener("resize", drawHeroDepth);
    heroDepthTick();
  }

  /* ---------- tool / feature page ---------- */
  function toolStats(tool) {
    if (Array.isArray(tool.stats) && tool.stats.length)
      return tool.stats.slice(0, 4).map(s =>
        Array.isArray(s) ? { v: s[0], l: s[1] } : { v: s.value, l: s.label });
    return [
      { v: tool.free ? "No signup" : "Free account", l: tool.free ? "Open it now" : CFG.partnerName + " referral + UID" },
      { v: (tool.tags && tool.tags[0]) || "Live", l: "Core read" },
      { v: "Public data", l: "No API keys, ever" },
      { v: "$0", l: "No card · no trial" }
    ];
  }
  function toolFeatures(tool) {
    if (Array.isArray(tool.features) && tool.features.length)
      return tool.features.map(f => Array.isArray(f) ? { t: f[0], d: f[1] } : { t: f.title, d: f.desc });
    const bullets = (tool.guide && tool.guide.bullets) || [];
    return bullets.slice(0, 6).map(b => {
      const split = String(b).split(/[:—–-]\s+/);
      return split.length > 1 && split[0].length < 60
        ? { t: split[0], d: split.slice(1).join(" — ") }
        : { t: (tool.tags || [])[0] || tool.name, d: b };
    });
  }
  function toolHowTo(tool) {
    if (Array.isArray(tool.howTo) && tool.howTo.length) return tool.howTo.slice(0, 4);
    const bullets = ((tool.guide && tool.guide.bullets) || []).slice(0, 4);
    const generic = [
      "Pick the symbol and timeframe — higher timeframes first, so context leads.",
      "Read the headline numbers before the chart; they frame what the picture means.",
      "Check agreement: one signal is a hint, stacked signals are a plan.",
      "Size any idea with the Position Size Calculator before acting on it."
    ];
    return bullets.length >= 4 ? bullets : generic;
  }
  /* Shell controls mirror the in-tool pickers (tools.js symbolPickerHtml):
     symbol is a search input + datalist over the full USDT-perp universe,
     timeframe is the full 14-TF set the accuracy core supports. */
  const SHELL_TFS = ["1m", "3m", "5m", "15m", "30m", "1h", "2h", "4h",
    "6h", "12h", "1d", "3d", "1w", "1M"];
  const normSymbol = raw => {
    let v = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (v && !v.endsWith("USDT")) v += "USDT";
    return /^[A-Z0-9]{2,16}USDT$/.test(v) ? v : null;
  };
  function toolPage(tool) {
    const symbolOpts = (CFG.symbols || []).map(s =>
      `<option value="${esc(s)}"></option>`).join("");
    const tfOpts = SHELL_TFS.map(s =>
      `<option ${s === "1h" ? "selected" : ""}>${esc(s)}</option>`).join("");
    const locked = !tool.free && !unlocked();
    const guide = tool.guide || { intro: tool.desc || "", bullets: [], faqs: [] };
    const faqs = (guide.faqs || []).concat([
      ["Is it free?", tool.free
        ? `Yes — the ${tool.name} opens with no signup. The other tools unlock free with a ${CFG.partnerName} referral account (code ${CFG.referralCode}) and your UID.`
        : `Yes — the ${tool.name} is part of the free account: open ${CFG.partnerName} through our referral (code ${CFG.referralCode}), enter your UID at signup, and all 17 tools unlock. No paid plan, no card.`],
      ["What if an exchange is blocked in my region?",
       "Tools try public endpoints from your browser with automatic fallback. A venue that is region-blocked shows as unavailable instead of being faked, and if no live feed is reachable you get clearly-labeled demo data with identical tool logic."]
    ]);
    const related = relatedTools(tool);
    view.innerHTML = `<div class="wrap tool-head">
      <a href="#tools" class="crumb">← All tools</a>
      <div class="tool-title-row">
        ${icon(tool.id)}
        <h1>${esc(tool.name)}</h1>
        <span class="pill ${tool.free ? "free" : "gated"}">${tool.free ? "Free · no signup" : esc(CFG.partnerName) + " referral required"}</span>
        ${(tool.tags || []).map(x => `<span class="tag">${esc(x)}</span>`).join("")}
      </div>
      <p class="tool-lead">${esc(tool.headline || tool.desc || "")}</p>
      <div class="stat-strip">${toolStats(tool).map(s =>
        `<div class="stat"><b>${esc(s.v)}</b><span>${esc(s.l)}</span></div>`).join("")}</div>
      <div class="controls">
        ${tool.noSymbol ? "" : `<label for="ctl-symbol">Symbol</label><input type="text" id="ctl-symbol" list="ctl-symbol-list" value="${esc(CFG.defaultSymbol || "BTCUSDT")}" placeholder="Search symbol…" autocomplete="off" spellcheck="false" aria-label="Symbol (search any USDT perpetual)"><datalist id="ctl-symbol-list">${symbolOpts}</datalist>`}
        ${tool.noTf ? "" : `<label for="ctl-tf">Timeframe</label><select id="ctl-tf">${tfOpts}</select>`}
        <button class="btn small ghost" id="ctl-refresh">Refresh</button>
        <span class="small muted" id="ctl-updated"></span>
      </div>
      <div class="lockwrap panel" id="tool-panel">
        <div id="tool-body"><div class="loading">Loading ${esc(tool.name)}…</div></div>
        ${locked ? `<div class="lockoverlay"><div class="lock-card">
          <span class="pill gated">Free account</span>
          <h3 style="margin:12px 0 8px">This tool is part of the free account</h3>
          <p class="muted" style="margin-bottom:16px">Unlock all 17 tools with your ${esc(CFG.partnerName)} UID (referral code ${esc(CFG.referralCode)}) — or use demo unlock to test everything now.</p>
          <button class="btn" id="lock-unlock">Unlock free</button></div></div>` : ""}
      </div>

      <section style="padding-top:44px"><span class="pill">What it shows</span>
        <h2 style="font-size:clamp(24px,3vw,32px)">${esc(tool.desc || tool.name)}</h2>
        <div class="feature-grid">${toolFeatures(tool).map(f =>
          `<div class="card"><h3>${esc(f.t)}</h3><p>${esc(f.d)}</p></div>`).join("")}</div>
      </section>

      <div class="guide" id="tool-guide">
        <h3>Guide: how to read the ${esc(tool.name)}</h3>
        <p>${esc(guide.intro || "")}</p>
        <ul>${(guide.bullets || []).map(b => `<li>${esc(b)}</li>`).join("")}</ul>
        <h3>How to read it, in four steps</h3>
        <div class="how-steps">${toolHowTo(tool).map((s, i) =>
          `<div class="card step"><div class="num">0${i + 1}</div><p>${esc(s)}</p></div>`).join("")}</div>
        <p class="small muted" style="margin-top:12px">General education, not trade signals. Scores and levels are decision support; the decision stays with you.</p>
        <h3>Frequently asked questions</h3>
        <div class="faq">${faqs.map(([q, a]) =>
          `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
      </div>

      <section style="padding-top:30px"><span class="pill">Pairs well with</span>
        <h2 style="font-size:clamp(24px,3vw,32px)">Related tools</h2>
        <div class="related-grid">${related.map((t, i) => toolCard(t, i, false)).join("")}</div>
        <p style="margin-top:22px;display:flex;gap:12px;flex-wrap:wrap">
          ${locked
            ? `<button class="btn" id="cta-unlock">Try the ${esc(tool.name)} — unlock free</button>`
            : `<a class="btn" href="#tools">Try another tool</a>`}
          <a class="btn ghost" href="#guides">Read the guides</a></p>
      </section>
      <div style="height:26px"></div></div>`;
    const body = $("tool-body");
    let shellSymbol = normSymbol(CFG.defaultSymbol) || "BTCUSDT";
    /* Populate the symbol datalist from the live futures universe;
       the config list rendered above stays as the offline fallback. */
    if (!tool.noSymbol && A.symbols) {
      A.symbols("futures").then(list => {
        const dl = $("ctl-symbol-list");
        if (!dl || !Array.isArray(list) || !list.length) return;
        const names = [...new Set(list.map(s => normSymbol(s && s.symbol ? s.symbol : s)).filter(Boolean))];
        if (names.length) dl.innerHTML = names.slice(0, 1200)
          .map(s => `<option value="${esc(s)}"></option>`).join("");
      }).catch(() => {});
    }
    const run = async () => {
      const symEl = $("ctl-symbol");
      const picked = symEl ? normSymbol(symEl.value) : null;
      if (picked) shellSymbol = picked;
      if (symEl) symEl.value = shellSymbol; /* uppercase + USDT suffix, or revert invalid */
      const symbol = shellSymbol;
      const tf = ($("ctl-tf") || {}).value || "1h";
      try {
        await tool.render(body, { symbol, tf });
        const u = $("ctl-updated");
        if (u) u.textContent = "Updated " + new Date().toLocaleTimeString() +
          (A.isDemo && A.isDemo() ? " · demo data (live feed unreachable)" : " · live public data");
      } catch (e) {
        body.innerHTML = `<div class="banner show">Something failed while loading this tool (${esc(e.message || e)}). Check your connection and press Refresh.</div>`;
      }
    };
    $("ctl-refresh").onclick = run;
    const tfEl = $("ctl-tf");
    if (tfEl) tfEl.onchange = run;
    const symInput = $("ctl-symbol");
    if (symInput) {
      /* Enter and change both commit; the unchanged guard stops the
         Enter-then-blur pair from re-running the tool twice. */
      const commitSymbol = () => {
        const v = normSymbol(symInput.value);
        if (!v) { symInput.value = shellSymbol; return; }
        symInput.value = v;
        if (v === shellSymbol) return;
        shellSymbol = v;
        run();
      };
      symInput.addEventListener("change", commitSymbol);
      symInput.addEventListener("keydown", e => { if (e.key === "Enter") commitSymbol(); });
    }
    if (locked) { $("lock-unlock").onclick = () => openModal("signup");
      const cta = $("cta-unlock"); if (cta) cta.onclick = () => openModal("signup"); }
    run();
    if (["order-flow", "futures-screener"].includes(tool.id)) /* sector screener self-refreshes every 60s */
      refreshTimer = setInterval(run, 60000);
    let scrollGuide = null;
    try { scrollGuide = sessionStorage.getItem("fft_scroll_guide");
      sessionStorage.removeItem("fft_scroll_guide"); } catch (e) {}
    if (scrollGuide === tool.id) {
      const g = $("tool-guide");
      if (g) setTimeout(() => g.scrollIntoView({ behavior: "smooth" }), 120);
    } else window.scrollTo(0, 0);
  }

  /* ---------- router ---------- */
  function route() {
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    if (window.__fftHeatTimer) { clearInterval(window.__fftHeatTimer); window.__fftHeatTimer = null; }
    if (window.__fftLiqClose) { try { window.__fftLiqClose(); } catch (e) {} window.__fftLiqClose = null; }
    closeMobileNav();
    const hash = location.hash || "#/";
    const m = hash.match(/^#\/tool\/([\w-]+)/);
    if (m) { const tool = TOOLS.find(t => t.id === m[1]); if (tool) return toolPage(tool); }
    home();
    const anchor = hash.replace("#", "");
    if (anchor && anchor !== "/") {
      const el = document.getElementById(anchor);
      if (el) setTimeout(() => el.scrollIntoView(), 30);
      else window.scrollTo(0, 0);
    } else window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  route();
})();
