/* Faizan Faisal Trades v4.3 — app shell.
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
  document.documentElement.classList.add("js");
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
    "order-flow": "Order flow & volume", "footprint": "Order flow & volume",
    "volume-profile": "Order flow & volume", "tpo": "Order flow & volume",
    "confluence-zones": "Levels",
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
  const sectorCount = () => Array.isArray(window.FFT_SECTORS) ? window.FFT_SECTORS.length : 26;
  const venues = () => (CFG.depthVenues && CFG.depthVenues.length) || 7;

  /* Route cleanup registry: terrain, rAF loops, timers and observers
     registered here are torn down on every route change (v4.1 leaked
     a window resize listener per home visit). */
  let routeCleanups = [];
  const onCleanup = fn => { routeCleanups.push(fn); };
  const runCleanups = () => {
    const fns = routeCleanups; routeCleanups = [];
    fns.forEach(fn => { try { fn(); } catch (e) {} });
  };
  const reducedMotion = () =>
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* Reveal-on-scroll: IO threshold .14, one-shot, stagger via --d. */
  function initReveal(root) {
    const els = (root || view).querySelectorAll(".rv:not(.in),.rv-scale:not(.in)");
    if (!els.length) return;
    if (reducedMotion() || typeof IntersectionObserver === "undefined") {
      els.forEach(el => el.classList.add("in")); return;
    }
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.05, rootMargin: "0px 0px 220px 0px" });
    els.forEach(el => io.observe(el));
    onCleanup(() => io.disconnect());
  }
  /* 450ms price/KPI flash on change (direction-aware). */
  function flash(el, dir) {
    if (!el || reducedMotion()) return;
    el.classList.remove("flash-up", "flash-down");
    void el.offsetWidth;
    el.classList.add(dir >= 0 ? "flash-up" : "flash-down");
    setTimeout(() => el.classList.remove("flash-up", "flash-down"), 450);
  }
  /* Persistent ladder rows: built once, updated in place so the bar
     width transitions actually run (v4.1 rebuilt innerHTML per tick). */
  function buildLadder(el, askN, bidN, withMid) {
    if (!el || el.dataset.built) return;
    el.dataset.built = "1";
    const row = side => `<div class="ladder-row ${side}"><i style="width:0%"></i>` +
      `<span class="lp">—</span><span class="lq">—</span></div>`;
    el.innerHTML = Array.from({ length: askN }, () => row("ask")).join("") +
      (withMid ? `<div class="ladder-mid"><span>Mid <b class="lm-mid">—</b></span>` +
        `<span class="lm-spread">Spread —</span></div>` : "") +
      Array.from({ length: bidN }, () => row("bid")).join("");
  }
  function updateLadder(el, asks, bids, mid, spread) {
    if (!el) return;
    const rows = el.querySelectorAll(".ladder-row");
    const askRows = [...rows].filter(r => r.classList.contains("ask"));
    const bidRows = [...rows].filter(r => r.classList.contains("bid"));
    const fill = (rowEls, data) => {
      const max = Math.max(...data.map(r => Math.log1p(r[1])), 0.01);
      rowEls.forEach((rowEl, i) => {
        const r = data[i], bar = rowEl.querySelector("i"),
          lp = rowEl.querySelector(".lp"), lq = rowEl.querySelector(".lq");
        if (!r) { bar.style.width = "0%"; lp.textContent = "—"; lq.textContent = "—"; return; }
        const prev = parseFloat(rowEl.dataset.px || "0");
        bar.style.width = Math.round(Math.log1p(r[1]) / max * 100) + "%";
        lp.textContent = fmtPx(r[0]); lq.textContent = fmtQty(r[1]);
        if (prev && prev !== r[0]) flash(lp, r[0] - prev);
        rowEl.dataset.px = r[0];
      });
    };
    fill(askRows, asks); fill(bidRows, bids);
    const midEl = el.querySelector(".lm-mid"), spEl = el.querySelector(".lm-spread");
    if (midEl && mid) midEl.textContent = fmtPx(mid);
    if (spEl) spEl.textContent = "Spread " +
      (spread ? spread.toFixed(spread < 1 ? 2 : 1) : "—");
  }

  /* ---------- chrome: brand, footer, nav, modal ---------- */
  document.title = CFG.name + " — Crypto Order Flow Terminal";
  ["brand-name", "foot-brand", "foot-brand2"].forEach(id => { if ($(id)) $(id).textContent = CFG.name; });
  if ($("foot-mark")) $("foot-mark").textContent = CFG.shortName;
  if ($("foot-domain")) $("foot-domain").textContent = CFG.domain;
  if ($("year")) $("year").textContent = new Date().getFullYear();
  if ($("version-tag")) $("version-tag").textContent = "v" + (CFG.version || "4.0");
  const footFill = (id, ids, direct) => {
    const el = $(id); if (!el) return;
    const byId = {}; TOOLS.forEach(t => { byId[t.id] = t; });
    el.innerHTML = ids.map(i => byId[i])
      .filter(Boolean).map(t => `<a href="#/${direct ? "tool" : "feature"}/${t.id}">${esc(t.name)}</a>`).join("");
  };
  footFill("foot-free", ["sector-screener", "confluence-dashboard", "position-size"], true);
  footFill("foot-flow", ["order-flow", "footprint", "volume-profile", "tpo",
    "confluence-zones", "anchored-vwap", "fibonacci"]);
  footFill("foot-screen", ["rsi-screener", "futures-screener", "trend-screener",
    "coin-report", "signals", "rsi-checker", "cipher-b"]);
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
    const uidWrap = $("uid-wrap");
    if (uidWrap) uidWrap.style.display = m === "signup" ? "" : "none";
    const forgot = $("modal-forgot");
    if (forgot) forgot.style.display = m === "login" ? "" : "none";
  }
  $("tab-signup").onclick = () => setAuthMode("signup");
  $("tab-login").onclick = () => setAuthMode("login");

  const navCta = $("nav-cta"), navLogin = $("nav-login");
  const refreshNav = () => {
    const s = session();
    const onAuth = /^#\/(login|signup)/.test(location.hash || "");
    navCta.textContent = (s || (unlocked() && !onAuth)) ? "Dashboard" : "Get started";
    if (navLogin) navLogin.textContent = s ? "Log out"
      : (unlocked() && !onAuth) ? "Unlocked ✓" : "Log in";
  };
  const passHash = (email, pass) => {
    let h1 = 2166136261, h2 = 424242;
    const str = email + "::" + pass;
    for (let i = 0; i < str.length; i++) {
      h1 = Math.imul(h1 ^ str.charCodeAt(i), 16777619);
      h2 = Math.imul(h2 ^ str.charCodeAt(i), 31) + i;
    }
    return (h1 >>> 0).toString(36) + "." + (h2 >>> 0).toString(36);
  };
  function doAuth(mode, emailRaw, uidRaw, passRaw, msg, after) {
    const email = String(emailRaw || "").trim().toLowerCase();
    const uid = String(uidRaw || "").trim();
    const pass = String(passRaw || "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { msg.textContent = "Please enter a valid email address."; return; }
    if (pass.length < 6) { msg.textContent = "Please enter a password of at least 6 characters."; return; }
    let users = {};
    try { users = JSON.parse(localStorage.getItem("fft_users") || "{}"); } catch (e) { users = {}; }
    let accountUid = uid;
    if (mode === "login") {
      if (!users[email]) { msg.textContent = "No account found for this email on this device — sign up first."; return; }
      if (!users[email].pass) {
        msg.textContent = "This account predates passwords. Sign up again with the same email and UID to set one.";
        return;
      }
      if (users[email].pass !== passHash(email, pass)) {
        msg.textContent = "That password does not match this account."; return;
      }
      accountUid = users[email].uid;
    } else {
      if (!/^[A-Za-z0-9-]{4,32}$/.test(uid)) { msg.textContent = "Please enter a valid " + CFG.partnerName + " UID (4–32 letters/numbers)."; return; }
      if (users[email] && users[email].uid !== uid) { msg.textContent = "This email is already registered with a different UID — log in instead."; return; }
      users[email] = { uid, pass: passHash(email, pass),
        createdAt: users[email] ? users[email].createdAt : Date.now() };
      localStorage.setItem("fft_users", JSON.stringify(users));
    }
    localStorage.setItem("fft_session", JSON.stringify({ email, uid: accountUid, ts: Date.now() }));
    localStorage.setItem("fft_unlocked", "1");
    localStorage.setItem("fft_uid", accountUid);
    msg.textContent = (mode === "signup" ? "Account created" : "Logged in") +
      " — all 17 tools are unlocked. Your session is saved on this device.";
    refreshNav();
    setTimeout(after || (() => { closeModal(); route(); }), 800);
    return true;
  }
  const modalForm = $("modal-form");
  if (modalForm) modalForm.addEventListener("submit", e => {
    e.preventDefault();
    doAuth(authMode, $("email-input").value, $("uid-input").value,
      ($("password-input") || {}).value, $("modal-msg"));
  });
  const wirePwToggle = (btnId, inputId) => {
    const btn = $(btnId), input = $(inputId);
    if (!btn || !input) return;
    btn.onclick = () => {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.textContent = show ? "Hide" : "Show";
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.setAttribute("aria-pressed", String(show));
    };
  };
  wirePwToggle("password-toggle", "password-input");
  const modalForgot = $("modal-forgot");
  if (modalForgot) modalForgot.onclick = e => {
    e.preventDefault(); closeModal();
    try { sessionStorage.setItem("fft_forgot", "1"); } catch (err) {}
    location.hash = "#/login";
    if ((location.hash || "") === "#/login") route();
  };
  const logout = () => {
    localStorage.removeItem("fft_session"); localStorage.removeItem("fft_unlocked");
    refreshNav(); route();
  };
  navCta.onclick = () => {
    location.hash = (session() || unlocked()) ? "#/dashboard" : "#/signup";
  };
  if (navLogin) navLogin.onclick = () => {
    if (session()) return logout();
    location.hash = unlocked() ? "#/dashboard" : "#/login";
  };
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
  const topbar = document.querySelector(".topbar");
  const progressEl = $("scroll-progress"), backTop = $("back-top");
  let scrollTicking = false;
  addEventListener("scroll", () => {
    if (scrollTicking) return; scrollTicking = true;
    requestAnimationFrame(() => {
      scrollTicking = false;
      const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
      if (topbar) topbar.classList.toggle("scrolled", y > 24);
      if (progressEl) progressEl.style.setProperty("--p", max > 0 ? String(y / max) : "0");
      if (backTop) backTop.classList.toggle("show", y > 700);
    });
  }, { passive: true });
  if (backTop) backTop.onclick = () =>
    scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });

  /* Command palette (Ctrl/Cmd+K): search tools + pages. */
  const paletteBack = $("palette-back"), paletteInput = $("palette-input"),
        paletteList = $("palette-list");
  const paletteItems = () => orderedTools().map(t =>
      ({ label: t.name, hint: t.free ? "Free tool" : "Tool", href: "#/tool/" + t.id }))
    .concat((window.FFT_PAGES ? window.FFT_PAGES.GUIDES : []).map(g =>
      ({ label: g.title, hint: "Guide", href: "#/guide/" + g.slug })))
    .concat([["All guides", "#/guides"], ["About", "#/about"],
      ["Compare", "#/compare"], ["Dashboard", "#/dashboard"],
      ["Log in", "#/login"], ["Sign up", "#/signup"],
      ["Risk disclaimer", "#/disclaimer"], ["Corrections", "#/corrections"]]
      .map(x => ({ label: x[0], hint: "Page", href: x[1] })));
  let paletteSel = 0;
  function renderPalette() {
    if (!paletteList) return;
    const q = (paletteInput.value || "").toLowerCase();
    const items = paletteItems().filter(i => i.label.toLowerCase().includes(q)).slice(0, 12);
    paletteSel = Math.min(paletteSel, Math.max(0, items.length - 1));
    paletteList.innerHTML = items.map((i, ix) =>
      `<a href="${i.href}" class="${ix === paletteSel ? "sel" : ""}">${esc(i.label)}<span>${esc(i.hint)}</span></a>`).join("")
      || `<p class="small muted" style="padding:14px">No matches.</p>`;
    paletteList.querySelectorAll("a").forEach(a =>
      a.addEventListener("click", closePalette));
  }
  function openPalette() {
    if (!paletteBack) return;
    paletteBack.classList.add("show"); paletteSel = 0;
    paletteInput.value = ""; renderPalette();
    setTimeout(() => paletteInput.focus(), 40);
  }
  function closePalette() { if (paletteBack) paletteBack.classList.remove("show"); }
  if (paletteBack) {
    paletteBack.addEventListener("click", e => { if (e.target === paletteBack) closePalette(); });
    paletteInput.addEventListener("input", () => { paletteSel = 0; renderPalette(); });
    paletteInput.addEventListener("keydown", e => {
      const links = paletteList.querySelectorAll("a");
      if (e.key === "ArrowDown") { e.preventDefault(); paletteSel = Math.min(paletteSel + 1, links.length - 1); renderPalette(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); paletteSel = Math.max(paletteSel - 1, 0); renderPalette(); }
      else if (e.key === "Enter" && links[paletteSel]) { closePalette(); location.hash = links[paletteSel].getAttribute("href"); }
    });
  }
  document.addEventListener("keydown", e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); }
    if (e.key === "Escape") closePalette();
  });

  /* Card cursor spotlight (delegated, rAF-throttled). */
  let spotTicking = false;
  document.addEventListener("pointermove", e => {
    const card = e.target.closest && e.target.closest(".card");
    if (!card || spotTicking) return;
    spotTicking = true;
    requestAnimationFrame(() => {
      spotTicking = false;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--x", ((e.clientX - r.left) / r.width * 100) + "%");
      card.style.setProperty("--y", ((e.clientY - r.top) / r.height * 100) + "%");
    });
  }, { passive: true });

  if (matchMedia("(pointer: fine)").matches && !reducedMotion()) {
    const ring = document.createElement("div");
    ring.className = "cursor-ring"; ring.setAttribute("aria-hidden", "true");
    document.body.appendChild(ring);
    let rx = -100, ry = -100, tx = -100, ty = -100;
    addEventListener("pointermove", e => {
      tx = e.clientX; ty = e.clientY;
      ring.style.opacity = "1";
      ring.classList.toggle("big",
        !!(e.target.closest && e.target.closest("a,button,summary,select,.card:has(a.open)")));
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { ring.style.opacity = "0"; });
    addEventListener("blur", () => { ring.style.opacity = "0"; });
    (function ringLoop() {
      if (!document.hidden) {
        rx += (tx - rx) * 0.18; ry += (ty - ry) * 0.18;
        ring.style.transform = `translate(${rx}px,${ry}px) translate(-50%,-50%)`;
      }
      requestAnimationFrame(ringLoop);
    })();
  }

  document.addEventListener("click", e => {
    const t = e.target.closest && e.target.closest("[data-toc]");
    if (!t) return;
    e.preventDefault();
    const el = document.getElementById(t.getAttribute("data-toc"));
    if (el) el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth" });
  });
  document.addEventListener("click", async e => {
    const b = e.target.closest && e.target.closest("[data-copy]");
    if (!b) return;
    const text = b.getAttribute("data-copy") || "";
    try { await navigator.clipboard.writeText(text); b.textContent = "Copied ✓"; }
    catch (err) { b.textContent = text; }
    setTimeout(() => { b.textContent = "Copy code"; }, 1800);
  });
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
  const ICON_COLORS = {
    "order-flow": "#ff7a1a", "footprint": "#a855f7", "volume-profile": "#13c2c2",
    "tpo": "#22d3ee", "sector-screener": "#22c55e", "rsi-screener": "#f59e0b",
    "futures-screener": "#f43f5e", "trend-screener": "#4ade80",
    "confluence-zones": "#ffb17a", "anchored-vwap": "#2f5bff",
    "fibonacci": "#e879f9", "coin-report": "#facc15",
    "confluence-dashboard": "#13c2c2", "signals": "#ff7a1a",
    "rsi-checker": "#fb923c", "cipher-b": "#38bdf8", "position-size": "#a3e635"
  };
  const icon = id => `<span class="icon" style="--ic:${ICON_COLORS[id] || "#ff7a1a"}"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[id] || ICONS["order-flow"]}</svg></span>`;
  const badge = t => `<span class="pill ${t.free ? "free" : "gated"}">${t.free ? "Free · no signup" : "Free account"}</span>`;
  /* Partner CTA: only link out when a real referral URL is configured.
     With the placeholder config, sending visitors to "#partner" (the
     section they are already reading) is a dead loop — route them to
     signup instead and keep the label honest. */
  const partnerLive = !CFG.partnerIsPlaceholder && /^https?:/.test(CFG.partnerUrl || "");
  const partnerCta = (cls) => partnerLive
    ? `<a class="${cls || "btn"}" href="${esc(CFG.partnerUrl)}" target="_blank" rel="noopener">Open ${esc(CFG.partnerName)} account</a>`
    : `<a class="${cls || "btn"}" href="#/signup">Create free account</a>`;
  const toolCard = (t, i, featured, toApp) => `<article class="card rv${featured ? " featured" : ""}" data-cat="${esc(TOOL_CATS[t.id] || "Tools")}" data-free="${t.free ? "1" : "0"}" style="--d:${Math.min(i || 0, 8)}">
    <div class="card-top">${icon(t.id)}${badge(t)}</div>
    <span class="card-cat">${esc(TOOL_CATS[t.id] || "Tools")}</span>
    <h3>${esc(t.name)}</h3><p>${esc(t.desc || "")}</p>
    <div class="tags">${(t.tags || []).map(x => `<span class="tag">${esc(x)}</span>`).join("")}</div>
    <a class="open" href="${toApp ? "#/tool/" + t.id : "#/feature/" + t.id}">${toApp ? "Open" : "Explore"} ${esc(t.name)} <span class="arr">→</span></a></article>`;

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
      <div class="hero-copy">
      <span class="pill eyebrow">Crypto order-flow terminal · 17 tools · 3 without signup</span>
      <h1><span class="line" style="--d:0"><span>Price shows</span></span><span class="line" style="--d:1"><span>the move.</span></span><span class="line outline" style="--d:2"><span>Order flow</span></span><span class="line orange" style="--d:3"><span>shows hands.</span></span></h1>
      <p class="sub">Order flow, <a href="#/tool/footprint">footprint charts</a>, volume profiles and
        market-wide screeners in your browser. Three tools open with no account — the other 14 unlock
        free with ${partnerLive ? `a ${esc(CFG.partnerName)} account through our referral` : "a free account and a partner-exchange UID"}.</p>
      <div class="hero-cta">
        <a class="btn" href="#/signup">Create free account</a>
        <a class="btn ghost" href="#/tool/sector-screener">Try a tool — no signup</a>
        <span class="hero-note">No install · no API keys · no card</span>
      </div>
      ${partnerLive ? `<p class="hero-partner-line">Official partner <b>${esc(CFG.partnerName)}</b> · code <b>${esc(CFG.referralCode)}</b>
        <button type="button" class="copy-code" data-copy="${esc(CFG.referralCode)}">Copy code</button></p>`
        : `<p class="hero-partner-line">Partner programme launching soon · 3 tools open now, no signup</p>`}
      <div class="stats">
        <div class="stat"><b data-count="${tools.length}">${tools.length}</b><span>Trading tools</span></div>
        <div class="stat"><b data-count="${venues()}">${venues()}</b><span>Exchanges</span></div>
        <div class="stat"><b id="stat-coins" data-count="${coins}">${coins ? coins.toLocaleString("en-US") : "—"}</b><span>Coins mapped</span></div>
        <div class="stat"><b>$0</b><span>Price</span></div>
      </div>
      </div>
      <a class="hero-disc" href="#tools" aria-label="Enter terminal — browse all 17 tools">
        <svg viewBox="0 0 200 200" aria-hidden="true"><defs>
          <path id="disc-circle" d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0"/></defs>
          <text><textPath href="#disc-circle">Enter terminal · 17 tools · 3 free · </textPath></text></svg>
        <span class="disc-arrow">Enter<br>terminal ↓</span></a>
      <div class="float-chips" aria-hidden="true">
        <span class="float-chip">Bid depth<b id="chip-depth">—</b></span>
        <span class="float-chip">Open interest<b id="chip-oi">—</b></span>
      </div>
      <div class="live-stage"><div class="live-panel" id="live-panel" aria-label="Live BTC order book">
        <div class="live-head">
          <span class="pair"><span class="live-dot" id="hero-live-dot"></span><span id="hero-pair">BTCUSDT · Perpetual</span>
            <span class="venue" id="hero-venue">connecting to public feed…</span>
            <span class="pill" id="hero-mode">Connecting…</span></span>
          <div class="hero-kpis" id="hero-kpis">
            ${["Last price", "24h change", "Funding", "Open interest", "24h volume", "Spread", "Bid / ask depth"]
              .map((l, i) => `<span>${l}<b data-kpi="${i}"${i === 0 ? ' class="big-price"' : ""}>—</b></span>`).join("")}
          </div>
        </div>
        <div class="live-grid">
          <div>
            <div class="chart-wrap"><canvas class="chart tall" id="hero-depth" role="img"
              aria-label="Depth terrain: each bar is a BTC price level, bar height is resting order size; green bids on the left, rose asks on the right"></canvas></div>
            <div class="depth-readout" id="hero-readout">Every bar is a price level — its height is the size resting there. Hover to inspect.</div>
            <div class="balance-bar" id="hero-balance" aria-label="Bid ask balance">
              <div class="bb-bids" style="width:50%">Bids —%</div>
              <div class="bb-mid">Top 50 levels · smoothed</div>
              <div class="bb-asks">Asks —%</div>
            </div>
          </div>
          <div class="ladder-box" aria-label="Order book ladder">
            <div class="ladder-head"><span>Price</span><span>Size · BTC</span></div>
            <div class="ladder-rows" id="hero-ladder"></div>
          </div>
        </div>
        <p class="small muted" style="margin-top:10px">Public exchange data, refreshed every 2.5 seconds — a picture of the book, not a forecast.
          <span id="hero-demo"></span></p>
      </div></div>
      </div>
      <div class="big-marquee" aria-hidden="true"><div class="big-marquee-track">
        ${[0, 1].map(() => `<span>Order flow</span><span class="solid">Volume profile</span><span>Footprint</span><span class="solid">Screeners</span><span>Confluence</span>`).join("")}
      </div></div>
      <div class="wrap"><div class="ticker-strip" aria-label="Major coins ticker"><div class="ticker-track" id="hero-ticker"><span class="tk"><b>BTC</b><span>connecting…</span></span></div></div></div>
      <div style="height:20px"></div>
    </div>

    <section id="tools"><div class="wrap">
      <div class="sec-head"><span class="pill">The toolkit</span>
      <h2>Every tool a trader <span class="ow">actually opens</span></h2>
      <p class="lead">Screeners to find the move, order flow to see who is behind it, and levels to know where it should stop.
        Three tools need no account; the rest unlock free with a partner-exchange UID.</p></div>
      <div class="filter-tabs" id="tool-filters" role="tablist" aria-label="Filter tools by category">
        ${["All tools", "Order flow & volume", "Screeners", "Levels", "Signals", "Risk"]
          .map((c, i) => {
            const n = c === "All tools" ? tools.length
              : tools.filter(t => TOOL_CATS[t.id] === c).length;
            return `<button role="tab" data-filter="${c}" class="${i === 0 ? "active" : ""}" aria-selected="${i === 0}">${c}<span class="cnt">${n}</span></button>`;
          }).join("")}
      </div>
      <div class="grid tools-grid" id="tools-grid">${tools.map((t, i) => toolCard(t, i, false)).join("")}</div>
    </div></section>

    <section id="partner"><div class="wrap"><div class="panel partner partner-rings">
      <span class="pill gated">${partnerLive ? "Official exchange partner" : "Exchange partner programme"}</span>
      <h2 class="partner-lockup"><span class="lockup-chip">${esc(CFG.shortName)}</span>
        <span class="x">×</span> <span class="lockup-chip partner-chip">${esc(CFG.partnerName)}</span></h2>
      <p class="lead">${partnerLive
        ? `Open your ${esc(CFG.partnerName)} account through our link with code <b>${esc(CFG.referralCode)}</b>, enter your ${esc(CFG.partnerName)} UID when you sign up here, and all 17 tools are yours — free, with no paid plan and no card.`
        : `The full terminal unlocks free with a partner-exchange UID. The partner programme is launching soon; until then, create your free account here and start with the three no-signup tools.`}</p>
      <div class="steps three">
        <div class="card step rv"><div class="num">1</div><h3>${partnerLive ? `Join ${esc(CFG.partnerName)} with our link + code` : "Open a partner-exchange account"}</h3>
          <p>${partnerLive ? `Use the referral link and enter code <b>${esc(CFG.referralCode)}</b> so the account is attached to ${esc(CFG.shortName)}.` : "Your exchange account stays yours — FFT never touches funds, passwords or API keys."}</p></div>
        <div class="card step rv"><div class="num">2</div><h3>Copy your UID</h3>
          <p>Your UID sits in your ${esc(CFG.partnerName)} profile. It is a public account number, not a password.</p></div>
        <div class="card step rv"><div class="num">3</div><h3>Unlock the terminal</h3>
          <p>Enter the UID at signup and every tool opens — free, in under a minute.</p></div>
      </div>
      <p class="partner-cta">
        ${/^https?:/.test(CFG.partnerUrl || "") ? partnerCta("btn") : ""}
        <button class="btn${/^https?:/.test(CFG.partnerUrl || "") ? " ghost" : ""}" id="partner-unlock">Unlock with UID</button>
        <a class="btn ghost" href="#/tool/sector-screener">Or start with a free tool</a></p>
      <p class="small muted">${esc(CFG.shortName)} never asks for your exchange password, API keys or funds — only your UID.${partnerLive ? `
        Enter code <b>${esc(CFG.referralCode)}</b> when you register so your account is attached to ${esc(CFG.shortName)}.` : ""}</p>
    </div></div></section>

    <section id="order-flow"><div class="wrap"><div class="feature-split"><div>
      <span class="pill">Order flow</span>
      <h2>See where size is resting, not where a line guesses it is</h2>
      <p class="lead">The Order Flow tool merges depth from up to ${venues()} exchanges into one ladder and puts CVD, open interest,
        funding, liquidations and whale-sized prints on the same screen — so you read the auction instead of guessing it.</p>
      <div class="feature-rows">
        ${[["Session volume profiles", "Daily, weekly and monthly profiles with the point of control, value area and naked POCs price has not revisited."],
           ["Bar Stats", "Volume, delta and delta % under every candle, so aggressive buying and selling are visible bar by bar."],
           ["CVD & divergence", "Cumulative volume delta tracked against price — when price rises but delta does not, someone is absorbing."],
           ["Liquidations", "Forced-close prints streamed live where the venue allows, so cascades are seen as they happen."],
           ["Whale prints", "Outsized trades summed per price and candle, flagged instead of buried in the tape."],
           [`${venues()}-exchange depth ladder`, "Spot resting size merged level by level across spot venues, with the venues that answered shown honestly. Perpetual resting size is not merged into this ladder."]]
          .map((x, i) => `<div class="feature-row rv" style="--d:${i % 3}"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join("")}
      </div>
      <p style="margin-top:22px"><a class="btn small" href="#/feature/order-flow">Explore Order Flow</a>
        <a class="btn ghost small" href="#/feature/footprint">Advanced Footprint Chart</a></p>
      </div>
      <div class="mini-widget" aria-label="Live aggregated depth preview">
        <div class="mini-head"><b id="mini-depth-title">BTCUSDT aggregated spot depth</b><span>Updated <span class="mini-clock" id="mini-depth-clock">—</span></span></div>
        <div class="mini-cols">
          <div class="ladder-box"><div class="ladder-head"><span>Asks</span><span>Size · BTC</span></div><div class="ladder-rows" id="mini-asks"></div></div>
          <div class="ladder-box"><div class="ladder-head"><span>Bids</span><span>Size · BTC</span></div><div class="ladder-rows" id="mini-bids"></div></div>
        </div>
        <p class="small muted" style="margin-top:10px" id="mini-depth-note">Querying venues from your browser…</p>
      </div>
      </div>
    </div></section>

    <section id="how"><div class="wrap">
      <div class="sec-head"><span class="pill">How it works</span><h2>Four questions, <span class="ow">asked in order</span></h2>
      <p class="lead">A setup earns attention only when it survives every step — and every step reads the same live data.</p></div>
      <div class="how-grid">
        <div class="how-step rv"><span class="num">01</span><h3>Screen</h3>
          <p>Four screeners cut hundreds of pairs down to the few actually moving.</p>
          <div class="tags"><span class="tag">Sector</span><span class="tag">RSI</span><span class="tag">Futures</span><span class="tag">Trend</span></div></div>
        <div class="how-step rv"><span class="num">02</span><h3>Read the flow</h3>
          <p>CVD, bar stats, walls, whale prints and liquidations show whether real size is behind the move.</p>
          <div class="tags"><span class="tag">Order Flow</span><span class="tag">Session VP</span><span class="tag">Bar Stats</span></div></div>
        <div class="how-step rv"><span class="num">03</span><h3>Locate the level</h3>
          <p>Volume profile, TPO, VWAPs and Fibonacci stack into graded zones where price should react.</p>
          <div class="tags"><span class="tag">Confluence Zones</span><span class="tag">VP</span><span class="tag">TPO</span><span class="tag">VWAP</span></div></div>
        <div class="how-step rv"><span class="num">04</span><h3>Size the risk</h3>
          <p>Turn the zone into entry, stop and targets, then size it so one loss stays one planned loss.</p>
          <div class="tags"><span class="tag">FFT Signals</span><span class="tag">Position Size</span></div></div>
      </div>
    </div></section>

    <section><div class="wrap"><div class="feature-split mirror"><div>
      <span class="pill">Volume profile &amp; TPO</span>
      <h2>Support and resistance, drawn by traded volume</h2>
      <p class="lead">Volume profile shows where the market actually did business: the point of control, the 70% value area and the thin
        zones price travels through fast. The TPO chart adds time — initial balance, open type and day type — with a plain-English read.</p>
      <div class="feature-rows">
        ${[["POC · VAH · VAL", "Developing and previous point of control and value-area edges, plus naked POCs still waiting to be revisited."],
           ["Market Profile sessions", "TPO letters per 30 minutes with initial balance and day-type classification, in plain language."],
           ["Anchored VWAPs", "Daily through yearly anchors with previous-period levels and distance from price."],
           ["Graded zones A–C", "Where profile, VWAP, Fibonacci, EMAs and structure stack, graded by how much agrees."],
           ["HVN / LVN", "High-volume nodes that act like shelves, low-volume nodes price crosses quickly."],
           ["Plain-English reads", "Every profile ships with a guide: what it shows, how to read it, where its limits are."]]
          .map((x, i) => `<div class="feature-row rv" style="--d:${i % 3}"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join("")}
      </div>
      <p style="margin-top:22px"><a class="btn small" href="#/feature/volume-profile">Explore Volume Profile</a>
        <a class="btn ghost small" href="#/feature/tpo">Explore TPO Chart</a></p>
      </div>
      <div class="mini-widget" aria-label="Live 24h volume profile preview">
        <div class="mini-head"><b>BTCUSDT spot 24h volume profile (close-binned approx.)</b><span id="mini-vp-note">loading…</span></div>
        <div class="chart-wrap"><canvas class="chart small" id="mini-vp" role="img" aria-label="24 hour volume profile bars by price with point of control"></canvas></div>
      </div>
      </div>
    </div></section>

    <section id="verification"><div class="wrap">
      <div class="sec-head"><span class="pill">Verified, not vibes</span>
      <h2>Numbers checked against <span class="ow">raw exchange data</span></h2>
      <p class="lead">An indicator that is slightly off is worse than none at all. So the method is boring on purpose:
        published formulas, automated tests over the indicator maths, live-versus-closed reads labeled where repainting
        would mislead, and every approximation disclosed inside its own tool guide instead of dressed up.</p></div>
      <div class="verify-grid">
        <div class="card verify-card rv"><b class="count" data-count="496">496</b><b class="big">Automated tests</b>
          <p>Indicator, chart-geometry, sector and data-layer suites run against the shipped code — known-answer fixtures, not snapshots of our own output.</p></div>
        <div class="card verify-card rv" style="--d:1"><b class="count" data-count="14">14</b><b class="big">Timeframes</b>
          <p>1m to monthly, live and closed-candle reads distinguished wherever repainting would mislead.</p></div>
        <div class="card verify-card rv" style="--d:2"><b class="count" data-count="${venues()}">${venues()}</b><b class="big">Venues in the ladder</b>
          <p>Aggregated depth shows which exchanges actually answered; blocked venues are labeled, never faked.</p></div>
        <div class="card verify-card rv" style="--d:3"><b class="count" data-count="${sectors}">${sectors}</b><b class="big">Sectors mapped</b>
          <p>${coins ? coins.toLocaleString("en-US") : "1,000+"} coins classified for rotation screening, median and cap-weighted.</p></div>
      </div>
      <div class="verify-grid" style="margin-top:16px">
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
        no repainting marks presented as history · simulated data always labeled as simulated.</p>
    </div></section>

    <section><div class="wrap">
      <div class="feature-split"><div>
      <span class="pill">Screeners</span>
      <h2>Scan the whole market in one table</h2>
      <p class="lead">The RSI Screener checks liquid perpetuals for overbought and oversold conditions across timeframes.
        The Futures Screener adds rolling change, funding and open interest. The Sector Screener — free, no signup —
        ranks ${sectors} sectors over ${coins ? coins.toLocaleString("en-US") + "+" : "hundreds of"} mapped coins so rotation is visible before it is obvious.</p>
      <div class="feature-rows">
        ${[["Sector Screener", "Which narrative money is rotating into, ranked by rolling 1H / 4H / 24H change. Free · no signup.", "sector-screener"],
           ["RSI Screener", "Stretched momentum across liquid pairs, overbought and oversold in one sortable table.", "rsi-screener"],
           ["Futures Screener", "Funding, open interest, volume and rolling change for perpetuals — where leverage is crowded.", "futures-screener"]]
          .map(x => `<div class="feature-row rv"><h3>${x[0]}</h3><p>${x[1]}</p>
            <a class="open" href="#/feature/${x[2]}">Explore ${x[0]} <span class="arr">→</span></a></div>`).join("")}
      </div>
      </div>
      <div class="mini-widget" aria-label="Live RSI snapshot">
        <div class="mini-head"><b>RSI snapshot — spot majors, 1H</b><span>Updated <span class="mini-clock" id="mini-rsi-clock">—</span></span></div>
        <div class="tablewrap"><table><thead><tr><th>Symbol</th><th>Last</th><th>24h</th><th>RSI 14 · 1H</th><th>Read</th></tr></thead>
        <tbody id="mini-rsi-body">${["BTC", "ETH", "SOL", "BNB", "XRP"].map(x =>
          `<tr><td><b>${x}</b></td><td>—</td><td>—</td><td>—</td><td>Scanning…</td></tr>`).join("")}</tbody></table></div>
        <p class="small muted" style="margin-top:10px">Live public data · refreshes every 60s · not a forecast</p>
      </div>
      </div>
    </div></section>

    <section><div class="wrap">
      <div class="sec-head"><span class="pill">Why one terminal</span><h2>Stop trading with <span class="ow">eight tabs open</span></h2></div>
      <div class="cols compare">
        <div class="panel rv"><h3>The usual setup</h3><ul>
          <li>A screener in one tab, an order book in another, charts in a third</li>
          <li>Checking RSI, VWAP and volume by hand before every entry</li>
          <li>Indicators that quietly disagree with the exchange's own candles</li>
          <li>Paying for order-flow and volume-profile tools separately</li></ul></div>
        <div class="panel good rv" style="--d:1"><h3>With ${esc(CFG.name)}</h3><ul>
          <li><b>One login</b> for 17 tools that share the same live data</li>
          <li><b>One score</b> per symbol from the Confluence Dashboard</li>
          <li><b>Honest maths</b>, with approximations labeled in every guide</li>
          <li><b>Free</b>: no card, no trial, no install</li></ul></div>
      </div>
    </div></section>

    <section id="community"><div class="wrap">
      <div class="sec-head"><span class="pill">Community</span><h2>Built in the open, <span class="ow">corrected in public</span></h2>
      <p class="lead">FFT is built by one trader-developer and improved from user reports:
        every formula is published in its guide, every approximation is labeled in its tool,
        and verified errors are fixed and recorded on the corrections page.</p>
      <div class="comm-chips" style="justify-content:center">
        <span class="comm-chip"><b>17</b> tools in one terminal</span>
        <span class="comm-chip"><b>14</b> plain-English guides</span>
        <span class="comm-chip"><b>${venues()}</b> venues in the depth ladder</span>
        <span class="comm-chip"><b>3</b> tools free, no signup</span>
        <span class="comm-chip">Corrections published, not buried</span>
      </div></div>
      <div class="cols">
        <div class="panel rv"><div class="builder-head"><span class="builder-avatar" aria-hidden="true">FF</span>
          <div><h3 style="font-size:20px">Faizan Faisal</h3>
          <p class="small muted">Builder · trader-developer</p></div></div>
          <p class="muted" style="line-height:1.75">I built the terminal I wanted open while trading:
          screeners to find the move, order flow to see who is behind it, levels to know where it
          should stop, and sizing so one loss stays one planned loss. If a number here is wrong,
          I want the report with the raw data — that is how it gets fixed.</p>
          <p style="margin-top:16px"><a class="btn small" href="#/signup">Join free — unlock all 17 tools</a>
          <a class="btn ghost small" href="#/about">About FFT</a>
          <a class="btn ghost small" href="#/corrections">Corrections policy</a>
          ${/^https?:/.test(CFG.discordUrl || "") ? `<a class="btn ghost small" href="${esc(CFG.discordUrl)}" target="_blank" rel="noopener">Join the Discord ↗</a>` : ""}</p></div>
        <div class="panel rv" style="--d:1"><h3 style="font-size:20px;margin-bottom:8px">Start where it is free</h3>
          <p class="muted" style="line-height:1.75">Three tools need no account at all. Run the
          Sector Screener, score a coin on the Confluence Dashboard, size the idea — then decide
          whether the other 14 are worth a free account.</p>
          <p style="margin-top:16px"><a class="btn small" href="#/tool/sector-screener">Sector Screener</a>
          <a class="btn ghost small" href="#/guides">All 14 guides</a></p></div>
      </div>
    </div></section>

    <section id="guides"><div class="wrap">
      <div class="sec-head"><span class="pill">Guides</span><h2>Learn to read the market, <span class="ow">tested on real data</span></h2>
      <p class="lead">Plain-English guides that ship inside the tools they explain — footprints, order flow, Market Profile,
        funding and sizing — each with what to look at first and where the method breaks.
        <a href="#/guides">All 14 guides →</a></p></div>
      <div class="grid guides-grid">
        ${[["How to read a footprint chart", "Bid × ask at every price: absorption, stacked imbalances, and why green means buying and purple means selling.", "footprint-chart", "8 min read"],
           ["Order flow, delta & absorption", "CVD, bar stats and whale prints — telling aggressive flow from resting size.", "order-flow-delta-absorption", "7 min read"],
           ["Volume Profile vs Market Profile", "POC and value area by volume, TPO letters by time, and when each one lies to you.", "volume-profile-vs-market-profile", "7 min read"],
           ["Funding rates & open interest", "Who pays to hold leverage, and what crowded positioning looks like before it unwinds.", "funding-and-open-interest", "6 min read"],
           ["Crypto sector rotation", "Ranking narratives by rolling change so you follow money, not headlines.", "sector-rotation", "5 min read"],
           ["How to calculate position size", "Portfolio, risk % and stop distance — the arithmetic that keeps one loss at one planned loss.", "position-size", "5 min read"]]
          .map((x, gi) => `<article class="card rv" style="--d:${gi % 3}"><div class="guide-visual"><canvas data-guide-art="${gi}" aria-hidden="true"></canvas></div><span class="pill">Guide</span><h3>${x[0]}</h3><p>${x[1]}</p>
            <p class="small muted" style="flex:none">${x[3]}</p>
            <a class="open" href="#/guide/${x[2]}">Read the guide <span class="arr">→</span></a></article>`).join("")}
      </div>
    </div></section>

    <section id="faq"><div class="wrap faq">
      <div class="sec-head"><span class="pill">FAQ</span><h2>Questions traders <span class="ow">ask first</span></h2></div><div style="height:14px"></div>
      ${[
        [`What is ${CFG.name}?`, "A browser-based crypto trading terminal with 17 tools: order flow, an advanced footprint chart, volume profile, TPO, sector / RSI / futures / trend screeners, confluence zones, anchored VWAP, Fibonacci levels, a coin report, a confluence dashboard, structured trade ideas, RSI and Cipher B checkers, and a position size calculator. Nothing to install."],
        ["Is it free?", `Yes. The Sector Screener, Confluence Dashboard and Position Size Calculator open with no signup. The other 14 tools need a free account via our ${CFG.partnerName} referral (code ${CFG.referralCode}) and your UID. No paid plan, no card, no trial.`],
        ["What is crypto order flow, and what does the tool show?", "Order flow separates aggressive market orders from resting limit orders. The Order Flow tool shows cumulative volume delta (CVD), bar stats per candle, session volume profiles, whale-sized prints, liquidations, funding, open interest and a depth ladder aggregated across venues — who is pushing, and where size is waiting."],
        ["Which exchanges does the data come from?", `The aggregated depth ladder queries ${venues()} venues (${(CFG.depthVenues || []).join(", ")}) from your browser and shows which ones answered; candles and screeners use public Binance/OKX-style endpoints with automatic fallback. Venues that are region-blocked or offline are shown as unavailable rather than silently faked, and if no live feed is reachable the tools show clearly-labeled simulated data.`],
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
        card.hidden = !(f === "All tools" || card.dataset.cat === f);
        if (!card.hidden) card.classList.add("in");
      });
    });
    countUpStats();
    const terrain = window.FFT_TERRAIN &&
      window.FFT_TERRAIN.mount($("hero-terrain"), document.querySelector(".hero"));
    if (terrain) onCleanup(() => terrain.destroy());
    drawGuideArt();
    buildLadder($("hero-ladder"), 6, 6, true);
    buildLadder($("mini-asks"), 8, 0, false);
    buildLadder($("mini-bids"), 0, 8, false);
    heroDepthInit();
    miniWidgetsInit();
    initReveal(view);
    const panel = $("live-panel");
    if (panel && typeof IntersectionObserver !== "undefined" && !reducedMotion()) {
      const io = new IntersectionObserver(es => {
        es.forEach(en => { if (en.intersectionRatio > 0.45) panel.classList.add("flat"); });
      }, { threshold: [0, 0.45, 0.7] });
      io.observe(panel);
      onCleanup(() => io.disconnect());
    } else if (panel) panel.classList.add("flat");
    refreshTimer = setInterval(() => { if (!document.hidden) heroDepthTick(); }, 2500);
  }

  /* ---------- hero depth terrain ----------
     Own renderer (not charts.js) so the flagship visual never looks broken:
     live depth when reachable, coherent labeled demo depth otherwise,
     wall bars capped for scale (hover shows exact size), price + size axes. */
  const hero = { bids: [], asks: [], last: 0, change: null, demo: true, hover: -1, busy: false, tick: 0,
    venue: "", funding: null, oi: null, vol24: null, stale: false, tickerAt: 0,
    dispBids: [], dispAsks: [], logMax: 0, depthRaf: 0, prevLast: 0 };
  const fmtPx = n => (+n).toLocaleString("en-US",
    { minimumFractionDigits: n >= 100 ? 1 : 2, maximumFractionDigits: n >= 100 ? 1 : n >= 1 ? 2 : 6 });
  const fmtUsd = n => !isFinite(+n) || !+n ? "—" :
    Math.abs(n) >= 1e9 ? "$" + (n / 1e9).toFixed(2) + "B" :
    Math.abs(n) >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" :
    "$" + Math.round(n).toLocaleString("en-US");
  const fmtQty = n => n >= 1000 ? Math.round(n).toLocaleString("en-US") : n >= 100 ? n.toFixed(1) : n >= 0.001 ? n.toFixed(3) : n.toFixed(5);

  const snapshotPrice = sym => {
    try {
      const snap = JSON.parse(localStorage.getItem("fft_snapshot") || "null");
      if (snap && snap.sym === sym && snap.price > 0 &&
          Date.now() - snap.ts < 864e5) return snap.price;
    } catch (e) {}
    return 0;
  };
  const saveSnapshot = (sym, price) => {
    try { localStorage.setItem("fft_snapshot",
      JSON.stringify({ sym, price, ts: Date.now() })); } catch (e) {}
  };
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
        out.push([base * (1 + side * (0.00002 + i * 0.0003)), qty]);
      }
      return out;
    };
    return { bids: mk(-1), asks: mk(1) };
  }
  function cleanSide(rows, desc) {
    const merged = new Map();
    (rows || []).forEach(r => {
      const px = +r[0], q = +r[1];
      if (isFinite(px) && isFinite(q) && px > 0 && q > 0)
        merged.set(px, (merged.get(px) || 0) + q);
    });
    return [...merged.entries()]
      .sort((a, b) => desc ? b[0] - a[0] : a[0] - b[0]).slice(0, 50);
  }
  /* Never display a crossed book: clamp both sides around the mid
     (or last price when the raw tops cross). */
  function cleanBook(bids, asks, last) {
    let b = cleanSide(bids, true), a = cleanSide(asks, false);
    if (!b.length || !a.length) return { bids: b, asks: a };
    const mid = b[0][0] < a[0][0] ? (b[0][0] + a[0][0]) / 2
      : (last > 0 ? last : (b[0][0] + a[0][0]) / 2);
    b = b.filter(r => r[0] < mid);
    a = a.filter(r => r[0] > mid);
    return { bids: b, asks: a, mid };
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
        const book = cleanBook(feed.bids, feed.asks, +feed.lastPrice);
        hero.bids = book.bids; hero.asks = book.asks;
        hero.demo = !!feed.demo;
        hero.stale = !!feed.stale;
        hero.ageMs = +feed.ageMs || 0;
        hero.venueChanged = !!(hero.venue && feed.venue && hero.venue !== feed.venue);
        hero.venue = feed.venue || "";
        /* Same-snapshot coherence: if the ticker last trade sits outside
           the book by more than the spread (parallel calls, fast tape),
           headline shows the book mid so price, ladder and spread agree. */
        const _mid = (hero.bids[0][0] + hero.asks[0][0]) / 2;
        const _spread = hero.asks[0][0] - hero.bids[0][0];
        hero.last = (+feed.lastPrice > 0 &&
          Math.abs(+feed.lastPrice - _mid) <= Math.max(_spread, _mid * 0.0002))
          ? +feed.lastPrice : _mid;
        hero.change = feed.priceChangePercent != null && isFinite(+feed.priceChangePercent) ? +feed.priceChangePercent : hero.change;
        hero.funding = feed.fundingRate != null && isFinite(+feed.fundingRate) ? +feed.fundingRate : null;
        hero.oi = feed.openInterest != null && isFinite(+feed.openInterest) && +feed.openInterest ? +feed.openInterest : null;
        hero.vol24 = feed.volume24h != null && isFinite(+feed.volume24h) && +feed.volume24h ? +feed.volume24h : null;
      } else {
        /* Fallback: depth + ticker in parallel, first paint never waits
           on a slow second call. */
        /* Perp panel => perp fallback (audit B-H3: spot book was shown
           under a Perpetual/Live label). */
        const [depth, ticker] = await Promise.all([
          A.depth ? A.depth(sym, 50, "futures").catch(() => null) : null,
          A.ticker24 ? A.ticker24(sym, "futures").catch(() => null) : null
        ]);
        const book = cleanBook(depth && depth.bids, depth && depth.asks,
          ticker && +ticker.lastPrice);
        const bids = book.bids, asks = book.asks;
        const apiDemo = (depth && depth.source === "demo") ||
          (ticker && ticker.source === "demo") || (A.isDemo ? !!A.isDemo() : false);
        const last = ticker && +ticker.lastPrice > 0 ? +ticker.lastPrice : 0;
        if (bids.length >= 8 && asks.length >= 8 && !apiDemo) {
          hero.bids = bids; hero.asks = asks; hero.demo = false;
          hero.stale = !!(depth && depth.stale);
          hero.ageMs = (depth && +depth.ageMs) || 0;
          hero.venue = ((depth && depth.source) || "") + " perp (fallback)";
          hero.funding = null; hero.oi = null; hero.vol24 = null;
          hero.last = last || (bids[0][0] + asks[0][0]) / 2;
        } else if (!hero.bids.length) {
          const base = last || hero.last || snapshotPrice(sym) ||
            (A.BASE && A.BASE[sym]) || 46850;
          const d = demoDepth(base);
          hero.bids = d.bids; hero.asks = d.asks; hero.demo = true; hero.last = base;
        }
        hero.change = ticker && isFinite(+ticker.priceChangePercent) ? +ticker.priceChangePercent : hero.change;
      }
    } catch (e) {
      if (!hero.bids.length) { const d = demoDepth(hero.last || snapshotPrice(CFG.defaultSymbol || "BTCUSDT") || 46850); hero.bids = d.bids; hero.asks = d.asks; hero.demo = true; }
    } finally {
      hero.busy = false;
      if (!hero.demo && hero.last > 0)
        saveSnapshot(CFG.defaultSymbol || "BTCUSDT", hero.last);
      const cv2 = $("hero-depth"); if (cv2 && cv2._markDirty) cv2._markDirty();
      updateHeroKpis(); renderLadder(); maybeTicker();
    }
  }
  function updateHeroKpis() {
    const kpis = $("hero-kpis"); if (!kpis) return;
    /* Symmetric ±0.15% window + EMA smoothing: raw top-50 sums swing
       wildly when one side's levels span a wider price range. */
    const midPx = hero.bids.length && hero.asks.length
      ? (hero.bids[0][0] + hero.asks[0][0]) / 2 : hero.last;
    void midPx;
    const bidQty = hero.bids.slice(0, 50).reduce((a, r) => a + r[1], 0);
    const askQty = hero.asks.slice(0, 50).reduce((a, r) => a + r[1], 0);
    const spread = hero.bids.length && hero.asks.length ? hero.asks[0][0] - hero.bids[0][0] : 0;
    const rawPct = bidQty + askQty > 0 ? bidQty / (bidQty + askQty) * 100 : 50;
    hero.bidPctSmooth = hero.bidPctSmooth == null ? rawPct
      : hero.bidPctSmooth * 0.78 + rawPct * 0.22;
    const bidPct = Math.round(hero.bidPctSmooth);
    const vals = [
      hero.last ? fmtPx(hero.last) : "—",
      hero.change == null ? "—" : pct(hero.change),
      hero.funding == null ? "—" : (hero.funding * 100).toFixed(4) + "%",
      fmtUsd(hero.oi), fmtUsd(hero.vol24),
      spread ? spread.toFixed(spread < 1 ? 2 : 1) : "—",
      bidPct + "% / " + (100 - bidPct) + "%"
    ];
    kpis.querySelectorAll("[data-kpi]").forEach((el, i) => {
      if (el.textContent !== vals[i]) {
        const numeric = parseFloat(String(vals[i]).replace(/[^0-9.\-]/g, ""));
        const prev = parseFloat(String(el.textContent).replace(/[^0-9.\-]/g, ""));
        el.textContent = vals[i];
        if (isFinite(numeric) && isFinite(prev) && numeric !== prev)
          flash(el, numeric - prev);
      }
      if (i === 1) el.className = hero.change == null ? "" : hero.change >= 0 ? "pos" : "neg";
    });
    const bal = $("hero-balance");
    if (bal) {
      const bids = bal.querySelector(".bb-bids"), asks = bal.querySelector(".bb-asks"),
            mid = bal.querySelector(".bb-mid");
      if (bids) { bids.style.width = bidPct + "%"; bids.textContent = "Bids " + bidPct + "%"; }
      if (asks) asks.textContent = "Asks " + (100 - bidPct) + "%";
      if (mid) mid.textContent = "Top 50 levels · smoothed";
    }
    const chipD = $("chip-depth"), chipOi = $("chip-oi");
    if (chipD) chipD.textContent = bidPct + "% bids";
    if (chipOi) chipOi.textContent = fmtUsd(hero.oi);
    const mode = $("hero-mode"), dot = $("hero-live-dot"), demo = $("hero-demo"), venue = $("hero-venue");
    const pair = $("hero-pair");
    if (pair) pair.textContent = (CFG.defaultSymbol || "BTCUSDT") + " · " +
      (hero.demo ? "Simulated" : hero.stale ? "Perpetual (stale)" : "Perpetual");
    if (mode) { mode.textContent = hero.demo ? "Simulated depth"
      : hero.stale ? "Stale · " + Math.max(1, Math.round((hero.ageMs || 0) / 1000)) + "s old · reconnecting"
      : "Live";
      mode.className = "pill " + (hero.demo ? "gated" : "free"); }
    if (dot) dot.className = "live-dot" + (hero.demo ? " demo" : "");
    if (venue) venue.textContent = hero.demo
      ? "simulated depth · live feed unreachable from this browser"
      : `${hero.venue ? hero.venue + " · " : ""}public API · refreshes every 2.5s${hero.venueChanged ? " · venue switched" : ""}`;
    if (demo) demo.textContent = hero.demo
      ? "Live feed unreachable from this browser, so this is a coherent simulated book at the last known price level — labeled, never passed off as live."
      : "";
  }
  function renderLadder() {
    const el = $("hero-ladder"); if (!el || !hero.bids.length) return;
    buildLadder(el, 6, 6, true);
    const spread = hero.asks.length && hero.bids.length ? hero.asks[0][0] - hero.bids[0][0] : 0;
    const mid = hero.asks.length ? (hero.bids[0][0] + hero.asks[0][0]) / 2 : hero.last;
    updateLadder(el, hero.asks.slice(0, 6).reverse(), hero.bids.slice(0, 6),
                 mid, spread);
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
          const all = await A.allTickers24("futures");
          const by = {}; (all || []).forEach(t => { by[t.symbol] = t; });
          rows = syms.map(x => by[x]).filter(Boolean)
            .map(t => ({ symbol: t.symbol, lastPrice: t.lastPrice, priceChangePercent: t.priceChangePercent }));
          if (all) { rows.demo = all.demo; rows.stale = all.stale; rows.ageMs = all.ageMs; rows.source = all.source; }
        } catch (e) {}
      }
    }
    if (!rows || !rows.length) {
      el.innerHTML = `<span class="tk"><b>Ticker</b><span>unavailable · retrying</span></span>`;
      delete el.dataset.key;
      return;
    }
    const stateTag = rows.demo ? "sim" : rows.stale ? "stale" : "live";
    const key = rows.map(t => t.symbol).join(",") + "|" + stateTag;
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      const TK_COLORS = { BTC: "#f7931a", ETH: "#627eea", SOL: "#14f195",
        BNB: "#f0b90b", XRP: "#25a4e8", DOGE: "#c2a633", ADA: "#3468d1",
        LINK: "#2a5ada", AVAX: "#e84142", SUI: "#4da2ff" };
      const item = t => { const base = String(t.symbol).replace(/USDT$/, "");
        return `<span class="tk" data-sym="${esc(t.symbol)}">` +
        `<span class="tk-ic" style="--ic:${TK_COLORS[base] || "#ffb17a"}" aria-hidden="true">${esc(base.slice(0, 2) || "?")}</span>` +
        `<b>${esc(base)}</b><span class="tk-px">—</span><span class="tk-ch"></span></span>`; };
      const stateHtml = rows.demo
        ? `<span class="tk"><b>Simulated</b><span>live feed unreachable</span></span>`
        : rows.stale
          ? `<span class="tk"><b>Stale</b><span>last good · ${Math.max(1, Math.round((rows.ageMs || 0) / 1000))}s old</span></span>`
          : "";
      const html = stateHtml + rows.map(item).join("");
      el.innerHTML = html + html; /* duplicated for the marquee loop; nodes persist */
    }
    /* Update text in place — replacing innerHTML restarted the marquee. */
    const bySym = {}; rows.forEach(t => { bySym[t.symbol] = t; });
    el.querySelectorAll(".tk").forEach(node => {
      const t = bySym[node.dataset.sym]; if (!t) return;
      const ch = +t.priceChangePercent;
      const px = node.querySelector(".tk-px"), chEl = node.querySelector(".tk-ch");
      /* One shared snapshot: the BTC ticker row shows the hero panel's
         price, not a second fetch's slightly different one. */
      const shown = node.dataset.sym === (CFG.defaultSymbol || "BTCUSDT") &&
        hero.last > 0 && !hero.demo ? hero.last : +t.lastPrice;
      const pxTxt = "$" + fmtPx(shown);
      if (px.textContent !== pxTxt) {
        const prev = parseFloat(px.dataset.v || "0");
        px.textContent = pxTxt; px.dataset.v = shown;
        if (prev && prev !== shown) flash(px, shown - prev);
      }
      chEl.textContent = isFinite(ch) ? pct(ch) : "";
      chEl.className = "tk-ch " + (ch >= 0 ? "pos" : "neg");
    });
  }
  function countUpStats() {
    const els = [...document.querySelectorAll("[data-count]")];
    const run = el => {
      const target = +el.getAttribute("data-count");
      if (!target) { el.textContent = "0"; return; }
      if (reducedMotion()) { el.textContent = target.toLocaleString("en-US"); return; }
      const t0 = performance.now(), dur = 1600;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        el.textContent = Math.round(target * (1 - Math.pow(1 - k, 4))).toLocaleString("en-US");
        if (k < 1 && document.body.contains(el)) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    if (typeof IntersectionObserver === "undefined") { els.forEach(run); return; }
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) { run(en.target); io.unobserve(en.target); }
      });
    }, { threshold: 0.4 });
    els.forEach(el => io.observe(el));
    onCleanup(() => io.disconnect());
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
          ctx.strokeStyle = up ? "rgba(34,197,94,.85)" : "rgba(244,63,94,.85)";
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
      let heroFallback = false;
      if ((!res || !res.bids || !res.bids.length) && hero.bids.length) {
        heroFallback = true;
        res = { bids: hero.bids, asks: hero.asks, venues: hero.venue ? [hero.venue] : [],
          source: hero.demo ? "demo" : hero.stale ? "stale" : "live" };
      }
      if (!res || !res.bids || !res.bids.length) return;
      const bids = cleanSide(res.bids, true), asks = cleanSide(res.asks, false);
      buildLadder(asksEl, 8, 0, false); buildLadder(bidsEl, 0, 8, false);
      updateLadder(asksEl, asks.slice(0, 8).reverse(), [], 0, 0);
      updateLadder(bidsEl, [], bids.slice(0, 8), 0, 0);
      const note = $("mini-depth-note"), clk = $("mini-depth-clock");
      const inc = res.includedVenues || res.venues || [];
      const stale = res.staleVenues || [];
      const title = $("mini-depth-title");
      if (title) title.textContent = heroFallback
        ? "BTCUSDT perpetual depth (hero fallback)"
        : "BTCUSDT aggregated spot depth" + (res.source === "demo" ? " — simulated"
            : res.source === "stale" ? " — stale" : "");
      if (note) note.textContent = heroFallback
        ? (hero.demo ? "Aggregated spot venues unreachable — showing the hero panel's labeled simulated perp book instead."
            : "Aggregated spot venues unreachable — showing the hero panel's single-venue perpetual book instead (not merged spot).")
        : inc.length && res.source !== "demo"
          ? `Spot books merged from ${inc.join(", ")}${stale.length ? " · holding last book for " + stale.join(", ") : ""}${res.crossed ? " · crossed venue excluded" : ""} — the same spot ladder the Order Flow tool shows. Perpetual resting size is not merged.`
          : "Live spot venues unreachable from this browser — showing labeled simulated depth, same spot ladder the Order Flow tool uses.";
      if (clk) clk.textContent = (res.source === "demo" ? "simulated · "
        : res.source === "stale" || heroFallback && hero.stale ? "stale · " : "") + clock();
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
          ctx.fillStyle = i === poc ? "#ff7a1a" : "rgba(19,194,194,.75)";
          ctx.fillRect(64, y + 1, Math.max(2, bw), Math.max(2, bh - 2));
          if (i % 7 === 0 || i === poc) {
            ctx.fillStyle = i === poc ? "#ffb17a" : "#9a9aa3";
            ctx.font = '11px "JetBrains Mono",monospace'; ctx.textAlign = "right";
            ctx.fillText(fmtPx(lo + (hi - lo) * i / bins), 58, y + bh - 2);
            if (i === poc) { ctx.textAlign = "left"; ctx.fillText("POC", 70 + bw, y + bh - 2); }
          }
        }
        const note = $("mini-vp-note");
        if (note) note.textContent = "POC " + fmtPx(lo + (hi - lo) * poc / bins) +
          (candles.source === "demo" ? " · simulated spot candles" : " · spot") +
          " · close-binned approx. · " + clock();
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
            ch: ticker ? +ticker.priceChangePercent : null, rsi,
            demo: (candles && candles.source === "demo") || (ticker && ticker.source === "demo"),
            stale: !!(ticker && ticker.stale) };
        }));
        const trs = body.querySelectorAll("tr");
        rows.forEach((r, i) => {
          const tr = trs[i]; if (!tr) return;
          const cells = tr.querySelectorAll("td");
          const vals = [r.sym.replace(/USDT$/, ""), r.last ? fmtPx(r.last) : "—",
            r.ch == null ? "—" : pct(r.ch),
            r.rsi == null ? "—" : r.rsi.toFixed(1),
            r.rsi == null ? "—" : r.rsi >= 70 ? "Overbought" : r.rsi <= 30 ? "Oversold" : "Neutral"];
          vals.forEach((v, ci) => {
            const cell = cells[ci]; if (!cell) return;
            if (ci === 0) { if (!cell.querySelector("b")) cell.innerHTML = "<b></b>";
              cell.querySelector("b").textContent = v; }
            else if (cell.textContent !== v) {
              const prev = parseFloat(cell.dataset.v || "NaN");
              cell.textContent = v;
              const num = parseFloat(v);
              if (isFinite(prev) && isFinite(num) && num !== prev) flash(cell, num - prev);
              if (isFinite(num)) cell.dataset.v = num;
            }
          });
          if (cells[2]) cells[2].className = r.ch == null ? "" : r.ch >= 0 ? "pos" : "neg";
          if (cells[4]) cells[4].className = r.rsi == null ? "" :
            r.rsi >= 70 ? "neg" : r.rsi <= 30 ? "pos" : "";
        });
        const clk = $("mini-rsi-clock");
        if (clk) clk.textContent = (rows.some(r => r.demo) ? "simulated · "
          : rows.some(r => r.stale) ? "stale · " : "") + clock();
      } catch (e) {}
    };
    depthTick(); vpTick(); rsiTick();
    const timers = [
      setInterval(() => { if (!document.hidden && $("mini-asks")) depthTick(); }, 5000),
      setInterval(() => { if (!document.hidden && $("mini-vp")) vpTick(); }, 60000),
      setInterval(() => { if (!document.hidden && $("mini-rsi-body")) rsiTick(); }, 60000)
    ];
    onCleanup(() => timers.forEach(clearInterval));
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
    /* Display quantities lerp toward targets in rAF (see heroDepthInit):
       bars glide between 2.5s ticks instead of teleporting. Prices and
       hover readout always use the exact target values. */
    const disp = (arr, targets) => targets.map((r, i) =>
      arr[i] == null ? r[1] : arr[i]);
    const dBids = disp(hero.dispBids, bids), dAsks = disp(hero.dispAsks, asks);
    const rows = bids.slice().reverse().map((r, i) =>
        ({ p: r[0], q: r[1], dq: dBids[bids.length - 1 - i], side: "bid" }))
      .concat(asks.map((r, i) => ({ p: r[0], q: r[1], dq: dAsks[i], side: "ask" })));
    const plot = { x: 46, y: 26, w: w - 46 - 16, h: h - 26 - 34 };
    /* Log scale with smoothed ceiling: one new wall no longer rescales
       all 100 bars in a single frame. */
    const sortedQ = rows.map(r => r.q).sort((a, b) => a - b);
    const p92 = sortedQ[Math.min(sortedQ.length - 1, Math.floor(sortedQ.length * 0.92))] || 0.01;
    const cap = Math.max(p92 * 1.9, 0.01);
    const targetLogMax = Math.log1p(cap);
    if (!hero.logMax) hero.logMax = targetLogMax;
    const logMax = hero.logMax;
    ctx.font = '11px "JetBrains Mono",ui-monospace,monospace';
    for (let i = 0; i <= 4; i++) {
      const v = Math.expm1(logMax * i / 4), yy = plot.y + plot.h - plot.h * i / 4;
      ctx.strokeStyle = "rgba(255,255,255,.10)"; ctx.beginPath();
      ctx.moveTo(plot.x, yy + 0.5); ctx.lineTo(plot.x + plot.w, yy + 0.5); ctx.stroke();
      ctx.fillStyle = "#9a9aa3"; ctx.textAlign = "right";
      ctx.fillText(fmtQty(v), plot.x - 7, yy + 3.5);
    }
    ctx.textAlign = "left"; ctx.fillStyle = "#9a9aa3";
    ctx.fillText("BTC resting", plot.x, 15);
    const slot = plot.w / rows.length;
    const midX = plot.x + slot * bids.length;
    rows.forEach((r, i) => {
      const capped = Math.log1p(r.dq) > logMax;
      const bh = Math.max(3, plot.h * Math.min(1, Math.log1p(r.dq) / logMax));
      const x = plot.x + slot * i, y = plot.y + plot.h - bh;
      const bw = Math.max(1.5, slot - 1.6);
      const dx = Math.min(5, slot * 0.45), dy = 5;
      const buy = r.side === "bid";
      const front = buy ? "rgba(34,197,94,.82)" : "rgba(244,63,94,.82)";
      const top = buy ? "rgba(134,239,172,.95)" : "rgba(253,164,175,.95)";
      const side = buy ? "rgba(21,128,61,.85)" : "rgba(159,18,57,.85)";
      ctx.fillStyle = side; /* side face */
      ctx.beginPath(); ctx.moveTo(x + bw, y); ctx.lineTo(x + bw + dx, y - dy);
      ctx.lineTo(x + bw + dx, plot.y + plot.h - dy); ctx.lineTo(x + bw, plot.y + plot.h);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = i === hero.hover ? "#f1f1f0" : front;
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = top; /* top face */
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y - dy);
      ctx.lineTo(x + bw + dx, y - dy); ctx.lineTo(x + bw, y); ctx.closePath(); ctx.fill();
      if (capped) { ctx.fillStyle = "#f5b544"; ctx.fillRect(x, y - dy - 3, bw, 2); }
    });
    /* mid line + last-price tag */
    ctx.strokeStyle = "rgba(241,241,240,.55)"; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(midX, plot.y - 6); ctx.lineTo(midX, plot.y + plot.h); ctx.stroke();
    ctx.setLineDash([]);
    if (hero.last) {
      const label = fmtPx(hero.last);
      ctx.font = '700 11.5px "JetBrains Mono",ui-monospace,monospace';
      const tw = ctx.measureText(label).width + 14;
      const tx = Math.max(plot.x, Math.min(midX - tw / 2, plot.x + plot.w - tw));
      ctx.fillStyle = "#ff7a1a";
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(tx, 2, tw, 19, 6); else ctx.rect(tx, 2, tw, 19);
      ctx.fill();
      ctx.fillStyle = "#140800"; ctx.textAlign = "center";
      ctx.fillText(label, tx + tw / 2, 15.5); ctx.textAlign = "left";
    }
    /* price axis: 5 ticks across the book */
    ctx.font = '11px "JetBrains Mono",ui-monospace,monospace'; ctx.fillStyle = "#9a9aa3";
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
    hero.hover = -1; hero.dispBids = []; hero.dispAsks = []; hero.logMax = 0;
    /* rAF tween loop: exponential approach (tau ~180ms) of displayed
       quantities + log ceiling toward each tick's targets. Redraws
       only while something is still moving or hover changed. */
    let lastT = 0, dirty = true;
    const tween = now => {
      hero.depthRaf = requestAnimationFrame(tween);
      if (document.hidden || !hero.bids.length) { lastT = now; return; }
      const dt = Math.min(64, now - (lastT || now)); lastT = now;
      const k = reducedMotion() ? 1 : 1 - Math.exp(-dt / 180);
      let moving = false;
      const approach = (disp, targets) => targets.map((r, i) => {
        const cur = disp[i] == null ? r[1] : disp[i];
        const next = cur + (r[1] - cur) * k;
        if (Math.abs(r[1] - next) > Math.max(0.001, r[1] * 0.001)) moving = true;
        return next;
      });
      hero.dispBids = approach(hero.dispBids, hero.bids);
      hero.dispAsks = approach(hero.dispAsks, hero.asks);
      const allQ = hero.bids.concat(hero.asks).map(r => r[1]).sort((a, b) => a - b);
      const p92 = allQ[Math.min(allQ.length - 1, Math.floor(allQ.length * 0.92))] || 0.01;
      const targetLogMax = Math.log1p(Math.max(p92 * 1.9, 0.01));
      if (!hero.logMax) hero.logMax = targetLogMax;
      hero.logMax += (targetLogMax - hero.logMax) * k;
      if (Math.abs(targetLogMax - hero.logMax) > 0.001) moving = true;
      if (moving || dirty) { drawHeroDepth(); dirty = false; }
    };
    hero.depthRaf = requestAnimationFrame(tween);
    onCleanup(() => cancelAnimationFrame(hero.depthRaf));
    cv._markDirty = () => { dirty = true; };
    let hoverQueued = false, hoverX = 0;
    const inspect = clientX => {
      const rows = cv._rows, plot = cv._plot; if (!rows || !plot) return;
      const rect = cv.getBoundingClientRect();
      const slot = plot.w / rows.length;
      const idx = Math.floor((clientX - rect.left - plot.x) / slot);
      const next = idx >= 0 && idx < rows.length ? idx : -1;
      if (next !== hero.hover) { hero.hover = next; dirty = true; }
      const read = $("hero-readout");
      if (read && hero.hover >= 0) {
        const r = rows[hero.hover];
        let cum = 0;
        for (const x of rows)
          if (x.side === r.side && (r.side === "bid" ? x.p >= r.p : x.p <= r.p)) cum += x.q;
        read.innerHTML = `<b class="${r.side === "bid" ? "pos" : "neg"}">${r.side === "bid" ? "Bid" : "Ask"}</b> ` +
          `at <b>${fmtPx(r.p)}</b> · resting <b>${fmtQty(r.q)} BTC</b> · cumulative to here <b>${fmtQty(cum)} BTC</b>` +
          (hero.demo ? " · simulated depth" : " · live");
      }
    };
    const queueInspect = clientX => {
      hoverX = clientX;
      if (hoverQueued) return; hoverQueued = true;
      requestAnimationFrame(() => { hoverQueued = false; inspect(hoverX); });
    };
    cv.addEventListener("mousemove", e => queueInspect(e.clientX));
    cv.addEventListener("touchstart", e => { if (e.touches[0]) queueInspect(e.touches[0].clientX); }, { passive: true });
    cv.addEventListener("mouseleave", () => { hero.hover = -1; dirty = true; });
    if (window.FFT_CHARTS && window.FFT_CHARTS.onResize)
      window.FFT_CHARTS.onResize(cv, () => { dirty = true; });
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
  function toolPage(tool, routeOpts) {
    routeOpts = routeOpts || {};
    const symbolOpts = (CFG.symbols || []).map(s =>
      `<option value="${esc(s)}"></option>`).join("");
    const initialTf = SHELL_TFS.includes(routeOpts.tf) ? routeOpts.tf : "1h";
    const tfOpts = SHELL_TFS.map(s =>
      `<option ${s === initialTf ? "selected" : ""}>${esc(s)}</option>`).join("");
    const locked = !tool.free && !unlocked();
    const guide = tool.guide || { intro: tool.desc || "", bullets: [], faqs: [] };
    const faqs = (guide.faqs || []).concat([
      ["Is it free?", tool.free
        ? `Yes — the ${tool.name} opens with no signup. The other tools unlock free with a partner-exchange UID.`
        : `Yes — the ${tool.name} is part of the free account: ${partnerLive ? `open ${CFG.partnerName} through our referral (code ${CFG.referralCode})` : "create a free account"}, enter your partner-exchange UID at signup, and all 17 tools unlock. No paid plan, no card.`],
      ["What if an exchange is blocked in my region?",
       "Tools try public endpoints from your browser with automatic fallback. A venue that is region-blocked shows as unavailable instead of being faked, and if no live feed is reachable you get clearly-labeled simulated data with identical tool logic."]
    ]);
    const related = relatedTools(tool);
    /* Every symbol tool ships its own picker; shell keeps only Refresh
       + updated stamp (no duplicate Symbol/Timeframe controls). */
    const shellBar = { "sector-screener": "none", "position-size": "none" }[tool.id] || "refresh";
    view.innerHTML = `<div class="wrap tool-head${tool.id === "position-size" ? " tool-narrow" : ""}">
      <a href="#tools" class="crumb">← All tools</a>
      <div class="tool-title-row">
        ${icon(tool.id)}
        <h1>${esc(tool.name)}</h1>
        <span class="pill ${tool.free ? "free" : "gated"}">${tool.free ? "Free · no signup" : partnerLive ? esc(CFG.partnerName) + " referral required" : "Free account"}</span>
        ${(tool.tags || []).map(x => `<span class="tag">${esc(x)}</span>`).join("")}
      </div>
      <p class="tool-lead">${esc(tool.headline || tool.desc || "")}</p>
      ${shellBar === "none" ? "" : `<div class="controls">
        ${shellBar === "full" && !tool.noSymbol ? `<label for="ctl-symbol">Symbol</label><input type="text" id="ctl-symbol" list="ctl-symbol-list" value="${esc(normSymbol(routeOpts.symbol) || CFG.defaultSymbol || "BTCUSDT")}" placeholder="Search symbol…" autocomplete="off" spellcheck="false" aria-label="Symbol (search any USDT perpetual)"><datalist id="ctl-symbol-list">${symbolOpts}</datalist>` : ""}
        ${shellBar === "full" && !tool.noTf ? `<label for="ctl-tf">Timeframe</label><select id="ctl-tf">${tfOpts}</select>` : ""}
        <button class="btn small ghost" id="ctl-refresh">Refresh</button>
        <span class="small muted" id="ctl-updated"></span>
      </div>`}
      <div id="tool-stale"></div>
      <div class="lockwrap panel" id="tool-panel">
        <div id="tool-body"><div class="skel-stack" aria-label="Loading ${esc(tool.name)}">
          <div class="skel" style="height:54px"></div>
          <div class="skel" style="height:320px"></div>
          <div class="skel" style="height:120px"></div>
        </div></div>
        
      </div>

      <section style="padding-top:44px"><span class="pill">What it shows</span>
        <h2 style="font-size:clamp(24px,3vw,32px)">Inside the ${esc(tool.name)}</h2>
        <div class="feature-grid">${toolFeatures(tool).map(f =>
          `<div class="card"><h3>${esc(f.t)}</h3><p>${esc(f.d)}</p></div>`).join("")}</div>
      </section>

      <div class="guide" id="tool-guide">
        <h3>Guide: how to read the ${esc(tool.name)}</h3>
        <p>${esc(guide.intro || "")}</p>
        <ul>${(guide.bullets || []).map(b => `<li>${esc(b)}</li>`).join("")}</ul>
        <h3>How to read it, in four steps</h3>
        <div class="how-steps">${toolHowTo(tool).map((s, i) =>
          `<div class="card step rv"><div class="num">0${i + 1}</div><p>${esc(s)}</p></div>`).join("")}</div>
        <p class="small muted" style="margin-top:12px">General education, not trade signals. Scores and levels are decision support; the decision stays with you.</p>
        <h3>Frequently asked questions</h3>
        <div class="faq">${faqs.map(([q, a]) =>
          `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
      </div>

      <div class="callout" style="max-width:880px"><b>How this tool is verified</b>
        <p>Published formulas, automated tests over the shipped maths, live-versus-closed
        reads labeled where repainting would mislead, and approximations disclosed in the
        guide above. Aggregated depth shows which venues answered; simulated data is always
        labeled as simulated. <a href="#verification">Method in full →</a></p></div>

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
    let shellSymbol = normSymbol(routeOpts.symbol) || normSymbol(CFG.defaultSymbol) || "BTCUSDT";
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
    let hasRendered = false, lastGoodAt = 0;
    const staleBox = () => $("tool-stale");
    const showStale = ageMs => {
      const box = staleBox(); if (!box) return;
      const age = ageMs < 90e3 ? Math.max(1, Math.round(ageMs / 1000)) + "s"
        : Math.round(ageMs / 60e3) + " min";
      box.innerHTML = `<span class="stale-badge">Stale data · last good ${age} ago · reconnecting</span>`;
    };
    const run = async () => {
      const symEl = $("ctl-symbol");
      const picked = symEl ? normSymbol(symEl.value) : null;
      if (picked) shellSymbol = picked;
      if (symEl) symEl.value = shellSymbol; /* uppercase + USDT suffix, or revert invalid */
      const symbol = shellSymbol;
      const tf = ($("ctl-tf") || {}).value || initialTf;
      /* Refresh keeps the current content on screen (progress bar via
         aria-busy) instead of blanking to a spinner. */
      if (hasRendered) body.setAttribute("aria-busy", "true");
      try {
        await tool.render(body, { symbol, tf });
        hasRendered = true; lastGoodAt = Date.now();
        const u = $("ctl-updated");
        if (u) u.textContent = "Updated " + new Date().toLocaleTimeString() +
          (A.isDemo && A.isDemo() ? " · simulated data (live feed unreachable)"
            : A.staleInfo && A.staleInfo() ? " · public data (some feeds stale — see tool banner)"
            : " · public data");
        const si = A.staleInfo ? A.staleInfo() : null;
        if (si && Date.now() - si.at < 120e3 && !(A.isDemo && A.isDemo()))
          showStale(si.ageMs);
        else if (staleBox()) staleBox().innerHTML = "";
        /* Free tools: cache last good render so an outage on the next
           visit shows real (stale-badged) data, not a blank/error. */
        if (tool.free) {
          try {
            const html = body.innerHTML;
            if (html.length < 400000)
              localStorage.setItem("fft_toolcache_" + tool.id,
                JSON.stringify({ ts: Date.now(), html }));
          } catch (e2) {}
        }
      } catch (e) {
        if (!hasRendered) {
          let restored = false;
          if (tool.free) {
            try {
              const rec = JSON.parse(localStorage.getItem(
                "fft_toolcache_" + tool.id) || "null");
              if (rec && rec.html && Date.now() - rec.ts < 864e5) {
                body.innerHTML = rec.html;
                showStale(Date.now() - rec.ts);
                restored = true; hasRendered = true;
              }
            } catch (e2) {}
          }
          if (!restored)
            body.innerHTML = `<div class="banner show">Something failed while loading this tool (${esc(e.message || e)}). Check your connection and try again.
              <p style="margin-top:12px"><button class="btn small" id="tool-retry">Retry</button></p></div>`;
        } else if (lastGoodAt) showStale(Date.now() - lastGoodAt);
        const retry = $("tool-retry");
        if (retry) retry.onclick = run;
        const u = $("ctl-updated");
        if (u && hasRendered) u.textContent = "Refresh failed — showing last good data.";
      } finally {
        body.removeAttribute("aria-busy");
      }
    };
    const refreshBtn = $("ctl-refresh"); if (refreshBtn) refreshBtn.onclick = run;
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
    const cta = $("cta-unlock"); if (cta) cta.onclick = () => openModal("signup");
    run();
    /* No shell auto-refresh: each tool owns its refresh timer and
       setting (v4.1 double-refreshed Order Flow and overrode the
       Futures Screener's 2/5-min choice with a shell 60s). */
    initReveal(view);
    let scrollGuide = null;
    try { scrollGuide = sessionStorage.getItem("fft_scroll_guide");
      sessionStorage.removeItem("fft_scroll_guide"); } catch (e) {}
    if (scrollGuide === tool.id) {
      const g = $("tool-guide");
      if (g) setTimeout(() => g.scrollIntoView({ behavior: "smooth" }), 120);
    } else window.scrollTo(0, 0);
  }

  /* ---------- feature (marketing) page per tool ----------
     Cards open these, not the app. Free tools get an Open button to
     the app; gated feature pages ARE the lock screen (no blurred
     teaser, no live tool behind an overlay). Unlocked users get Open. */
  function featurePage(tool) {
    const guide = tool.guide || { intro: tool.desc || "", bullets: [], faqs: [] };
    const faqs = (guide.faqs || []).concat([
      ["Is it free?", tool.free
        ? `Yes — the ${tool.name} opens with no signup. The other tools unlock free with a partner-exchange UID.`
        : `Yes — the ${tool.name} is part of the free account: ${partnerLive ? `open ${CFG.partnerName} through our referral (code ${CFG.referralCode})` : "create a free account"}, enter your partner-exchange UID at signup, and all 17 tools unlock. No paid plan, no card.`],
      ["What if an exchange is blocked in my region?",
       "Tools try public endpoints from your browser with automatic fallback. A venue that is region-blocked shows as unavailable instead of being faked, and if no live feed is reachable you get clearly-labeled simulated data with identical tool logic."]
    ]);
    const canOpen = tool.free || unlocked();
    const words = tool.name.split(" ");
    const titleHtml = words.length > 1
      ? esc(words.slice(0, -1).join(" ")) + ' <span class="orange">' + esc(words[words.length - 1]) + "</span>"
      : esc(tool.name);
    const stats = toolStats(tool).slice(0, 3);
    view.innerHTML = `<div class="wrap">
      <div style="padding-top:40px"><a href="#tools" class="crumb">← All tools</a>
        <span class="crumb"> / ${esc(TOOL_CATS[tool.id] || "Tools")}</span></div>
      <div class="feature-hero" style="padding-top:26px">
        <div>
          <span class="pill ${tool.free ? "free" : "gated"}">${tool.free ? "Free · no signup" : partnerLive ? esc(CFG.partnerName) + " referral required" : "Free account"}</span>
          <h1>${titleHtml}</h1>
          <p class="lead" style="color:var(--muted);font-size:18px;line-height:1.7;max-width:620px">${esc(tool.headline || tool.desc || "")}</p>
          <p style="color:var(--muted);line-height:1.75;max-width:620px;margin-top:14px">${esc(guide.intro || tool.desc || "")}</p>
          <div class="hero-cta" style="margin-top:26px">
            ${canOpen
              ? `<a class="btn" href="#/tool/${tool.id}">Open ${esc(tool.name)} →</a>`
              : `<a class="btn" href="#/signup">Create free account</a>
                 <a class="btn ghost" href="#/tool/sector-screener">Try a free tool</a>`}
          </div>
          <div class="stat-strip" style="grid-template-columns:repeat(3,1fr)">
            ${stats.map(s => `<div class="stat"><b>${esc(s.v)}</b><span>${esc(s.l)}</span></div>`).join("")}
          </div>
        </div>
        <div class="preview-panel" aria-label="${esc(tool.name)} preview">
          <div class="mini-head"><b>${esc(tool.name)} — live preview</b>
            <span class="preview-status" id="preview-status">Connecting to live feed…</span></div>
          <div class="preview-skel skel" id="preview-skel" aria-hidden="true"></div>
          <canvas data-preview-art="${esc(tool.id)}" role="img" hidden
            aria-label="Live preview of the ${esc(tool.name)} read from public market data"></canvas>
          <div class="tags" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:14px">
            ${(tool.tags || []).map(x => `<span class="tag">${esc(x)}</span>`).join("")}
          </div>
          <p class="small muted" style="margin-top:12px;line-height:1.65">${esc(tool.desc || "")}
            The preview reads the same public feed as the tool; if that feed is unreachable
            from your browser it is labeled simulated, never passed off as live.</p>
        </div>
      </div>

      <section style="padding:90px 0 0"><span class="pill">What it shows</span>
        <h2 style="font-size:clamp(26px,3.6vw,42px)">Inside the ${esc(tool.name)}</h2>
        <div class="feature-grid">${toolFeatures(tool).map((f, i) =>
          `<div class="card rv" style="--d:${i % 3}"><h3>${esc(f.t)}</h3><p>${esc(f.d)}</p></div>`).join("")}</div>
      </section>

      <div class="guide" id="tool-guide">
        <h3>Guide: how to read the ${esc(tool.name)}</h3>
        <p>${esc(guide.intro || "")}</p>
        <ul>${(guide.bullets || []).map(b => `<li>${esc(b)}</li>`).join("")}</ul>
        <h3>How to read it, in four steps</h3>
        <div class="how-steps">${toolHowTo(tool).map((s, i) =>
          `<div class="card step rv"><div class="num">0${i + 1}</div><p>${esc(s)}</p></div>`).join("")}</div>
        <p class="small muted" style="margin-top:12px">General education, not trade signals. Scores and levels are decision support; the decision stays with you.</p>
        <h3>Frequently asked questions</h3>
        <div class="faq">${faqs.map(([q, a]) =>
          `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
      </div>

      <div class="callout" style="max-width:880px"><b>How this tool is verified</b>
        <p>Published formulas, automated tests over the shipped maths, live-versus-closed
        reads labeled where repainting would mislead, and approximations disclosed in the
        guide above. <a href="#verification">Method in full →</a></p></div>

      <section style="padding:60px 0 0"><span class="pill">Pairs well with</span>
        <h2 style="font-size:clamp(26px,3.6vw,42px)">Related tools</h2>
        <div class="related-grid">${relatedTools(tool).map((t, i) => toolCard(t, i, false)).join("")}</div>
        <p style="margin-top:26px;display:flex;gap:12px;flex-wrap:wrap">
          ${canOpen
            ? `<a class="btn" href="#/tool/${tool.id}">Open ${esc(tool.name)}</a>`
            : `<a class="btn" href="#/signup">Unlock ${esc(tool.name)} — free</a>
               <a class="btn ghost" href="#/tool/confluence-dashboard">Try a free tool</a>`}
          <a class="btn ghost" href="#/guides">Read the guides</a></p>
      </section>
      <div style="height:40px"></div></div>`;
    livePreview(tool.id);
    initReveal(view);
    window.scrollTo(0, 0);
  }
  /* Live feature previews (v4.3): every preview reads the same public
     feed layer as the tools (heroFeed / klines / tickerStrip /
     allTickers24 / confluence) and draws the shape that tool actually
     shows — ladder for order flow, bid×ask rows for footprint, sector
     bars for the screener, WaveTrend for Cipher B, verdict for
     signals/report/dashboard. Connecting shows a skeleton; an
     unreachable feed is labeled simulated with prices at the shared
     snapshot level, never a stale mock. */
  const PREVIEW_MAJORS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT",
    "XRPUSDT", "DOGEUSDT", "ADAUSDT", "LINKUSDT"];
  async function previewFetch(id) {
    const sym = CFG.defaultSymbol || "BTCUSDT";
    const IND = window.FFT_IND || {};
    if (id === "order-flow") {
      const feed = A.heroFeed ? await A.heroFeed(sym) : null;
      if (!feed || !feed.bids || feed.bids.length < 6) throw new Error("no depth");
      const book = cleanBook(feed.bids, feed.asks, +feed.lastPrice);
      return { kind: "ladder", demo: !!feed.demo, stale: !!feed.stale,
        ageMs: feed.ageMs || 0, last: +feed.lastPrice,
        bids: book.bids.slice(0, 7), asks: book.asks.slice(0, 7) };
    }
    if (id === "sector-screener") {
      const all = A.allTickers24 ? await A.allTickers24("futures") : [];
      const by = {}; (all || []).forEach(t => { by[t.symbol] = +t.priceChangePercent; });
      const rows = (window.FFT_SECTORS || []).map(sec => {
        const vals = (sec.coins || []).map(c => by[c.s + "USDT"]).filter(isFinite)
          .sort((a, b) => a - b);
        const mid = Math.floor(vals.length / 2);
        return { name: sec.name, n: vals.length,
          med: vals.length ? (vals.length % 2 ? vals[mid]
            : (vals[mid - 1] + vals[mid]) / 2) : null };
      }).filter(r => r.med !== null && r.n >= 2)
        .sort((a, b) => b.med - a.med);
      if (rows.length < 4) throw new Error("no sectors");
      const picked = [], seen = new Set();
      rows.slice(0, 4).concat(rows.slice(-4)).forEach(r => {
        if (!seen.has(r.name)) { seen.add(r.name); picked.push(r); }
      });
      return { kind: "sectors", demo: all.source === "demo",
        stale: !!all.stale, ageMs: all.ageMs || 0, rows: picked };
    }
    if (id === "rsi-screener") {
      const rows = await Promise.all(PREVIEW_MAJORS.map(async s2 => {
        try {
          const cs = await A.klines(s2, "1h", 220, { market: "futures" });
          const closes = (cs || []).map(c => c.close);
          const r = IND.rsi ? IND.rsi(closes.slice(0, -1), 14) : [];
          const vals = r.filter(v => v !== null && isFinite(v));
          return vals.length ? { sym: s2.replace(/USDT$/, ""), rsi: vals[vals.length - 1],
            px: closes[closes.length - 1], source: cs && cs.source } : null;
        } catch (e) { return null; }
      }));
      const okRows = rows.filter(Boolean);
      if (okRows.length < 4) throw new Error("no rsi");
      return { kind: "rsi", demo: okRows.some(r => r.source === "demo"), rows: okRows };
    }
    if (["futures-screener", "trend-screener"].includes(id)) {
      const strip = A.tickerStrip ? await A.tickerStrip(PREVIEW_MAJORS) : null;
      if (!strip || !strip.length) throw new Error("no strip");
      return { kind: "majors", demo: !!strip.demo, stale: !!strip.stale, ageMs: strip.ageMs || 0,
        rows: strip.map(t => ({ sym: String(t.symbol).replace(/USDT$/, ""),
          px: +t.lastPrice, ch: +t.priceChangePercent })) };
    }
    if (["confluence-dashboard", "coin-report", "signals"].includes(id)) {
      if (!H.confluence) throw new Error("no confluence");
      const [conf, candles] = await Promise.all([
        H.confluence(sym, "futures"),
        A.klines ? A.klines(sym, "1h", 80, { market: "futures" }).catch(() => null) : null]);
      let atr = null;
      if (candles && candles.length > 20 && IND.atr) {
        const a = IND.atr(candles, 14);
        atr = IND.lastValue ? IND.lastValue(a) : a[a.length - 1];
      }
      return { kind: "verdict",
        demo: !!(conf.demo || (candles && candles.source === "demo")),
        score: conf.score, price: conf.price, atr: isFinite(atr) ? atr : null,
        rows: conf.rows || [] };
    }
    if (id === "position-size") {
      return { kind: "sizing", demo: false, example: true };
    }
    const tf = id === "footprint" || id === "volume-profile" || id === "tpo" ? "15m" : "1h";
    /* Same feed shape as the tools: futures, 520 candles — the RSI
       preview must agree with the RSI Checker, not a spot/160 read. */
    const limit = id === "footprint" ? 48 : 520;
    const candles = A.klines ? await A.klines(sym, tf, limit, { market: "futures" }) : null;
    if (!candles || candles.length < 20) throw new Error("no candles");
    return { kind: "candles", demo: candles.source === "demo", candles, tf };
  }
  function drawPreview(cv, id, d) {
    const w = cv.clientWidth || 520, h = 240;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '11px "JetBrains Mono",monospace';
    const GREEN = "#22c55e", ROSE = "#f43f5e", PURPLE = "#a855f7",
      TEAL = "#13c2c2", ORANGE = "#ff7a1a", GREY = "#9a9aa3", TXT = "#f1f1f0";
    ctx.strokeStyle = "rgba(255,255,255,.07)";
    for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, h * i / 5); ctx.lineTo(w, h * i / 5); ctx.stroke(); }
    const label = (t, x, y, color, align) => {
      ctx.fillStyle = color || GREY; ctx.textAlign = align || "left";
      ctx.fillText(t, x, y); ctx.textAlign = "left";
    };
    if (d.kind === "ladder") {
      const rows = d.asks.slice().reverse().map(r => ({ p: r[0], q: r[1], ask: true }))
        .concat(d.bids.map(r => ({ p: r[0], q: r[1], ask: false })));
      const max = Math.max(...rows.map(r => Math.log1p(r.q)), 0.01);
      const rh = (h - 16) / rows.length;
      rows.forEach((r, i) => {
        const y = 8 + i * rh;
        ctx.fillStyle = r.ask ? "rgba(244,63,94,.30)" : "rgba(34,197,94,.30)";
        ctx.fillRect(w * 0.42, y + 1, (w * 0.54) * Math.log1p(r.q) / max, rh - 3);
        label(fmtPx(r.p), w * 0.40, y + rh - 5, r.ask ? "#fda4af" : "#86efac", "right");
        label(fmtQty(r.q), w * 0.44, y + rh - 5, TXT);
      });
      label("BTCUSDT perpetual depth · size in BTC", 4, h - 2, GREY);
      return;
    }
    if (d.kind === "sectors" || d.kind === "majors" || d.kind === "rsi") {
      const rows = d.kind === "sectors"
        ? d.rows.map(r => ({ name: r.name, v: r.med, extra: r.n + " coins" }))
        : d.kind === "rsi"
        ? d.rows.map(r => ({ name: r.sym, v: r.rsi - 50, disp: r.rsi.toFixed(1), extra: "$" + fmtPx(r.px) }))
        : d.rows.map(r => ({ name: r.sym, v: r.ch, extra: "$" + fmtPx(r.px) }));
      const max = Math.max(...rows.map(r => Math.abs(r.v)), 0.1);
      const rh = (h - 24) / rows.length;
      /* v4.4: fixed columns — labels can never run under the bars.
         Name (truncated) | diverging bar | value column at right. */
      const nameW = Math.min(168, Math.max(92, w * 0.32));
      const barLeft = nameW + 14, barRight = w - 128, midX = (barLeft + barRight) / 2;
      const maxBar = Math.max(24, (barRight - barLeft) / 2);
      const trunc = (t, maxW) => {
        if (ctx.measureText(t).width <= maxW) return t;
        let out = t;
        while (out.length > 3 && ctx.measureText(out + "…").width > maxW) out = out.slice(0, -1);
        return out + "…";
      };
      ctx.strokeStyle = "rgba(255,255,255,.18)";
      ctx.beginPath(); ctx.moveTo(midX, 6); ctx.lineTo(midX, h - 18); ctx.stroke();
      rows.forEach((r, i) => {
        const y = 8 + i * rh, bw = maxBar * Math.abs(r.v) / max;
        ctx.fillStyle = r.v >= 0 ? "rgba(34,197,94,.75)" : "rgba(244,63,94,.75)";
        ctx.fillRect(r.v >= 0 ? midX : midX - bw, y + 2, Math.max(2, bw), rh - 6);
        label(trunc(r.name, nameW - 4), nameW, y + rh - 6, TXT, "right");
        label(r.disp || pct(r.v), w - 62, y + rh - 6,
          r.v >= 0 ? "#86efac" : "#fda4af", "right");
        if (d.kind === "majors")
          label(trunc(r.extra, 54), w - 4, y + rh - 6, GREY, "right");
        else
          label(trunc(r.extra, 54), w - 4, y + rh - 6, GREY, "right");
      });
      label(d.kind === "sectors" ? "Sector median 24H change" : d.kind === "rsi" ? "RSI 14 · 1H closed · bar = distance from 50" : "Majors · 24H change", 4, h - 2, GREY);
      return;
    }
    if (d.kind === "verdict") {
      const score = d.score, price = d.price;
      label("BTCUSDT", 6, 26, GREY);
      ctx.font = '700 30px "JetBrains Mono",monospace';
      label("$" + fmtPx(price), 6, 60, TXT);
      ctx.font = '11px "JetBrains Mono",monospace';
      label("Confluence " + score + " / 20", 6, 88, score >= 12 ? "#86efac" : score <= 8 ? "#fda4af" : "#fcd9a0");
      const bw = (w - 12) / 20;
      for (let i = 0; i < 20; i++) {
        ctx.fillStyle = i < score ? (score >= 12 ? GREEN : score <= 8 ? ROSE : "#f59e0b")
          : "rgba(255,255,255,.12)";
        ctx.fillRect(6 + i * bw, 98, bw - 3, 14);
      }
      if (id === "signals" && d.atr) {
        const long = score >= 10, dir = long ? 1 : -1;
        const lines = [["Entry", price], ["Stop (1.5 ATR)", price - dir * 1.5 * d.atr],
          ["Target 1 (2 ATR)", price + dir * 2 * d.atr], ["Target 2 (3.5 ATR)", price + dir * 3.5 * d.atr]];
        lines.forEach((L, i) => {
          const y = 140 + i * 24;
          label(L[0], 6, y, GREY);
          label("$" + fmtPx(L[1]), w * 0.55, y, i === 1 ? "#fda4af" : i > 1 ? "#86efac" : TXT);
        });
        label((long ? "Long lean" : "Short lean") + " · levels from live ATR, not a recommendation", 6, h - 2, GREY);
      } else {
        (d.rows || []).slice(0, 5).forEach((r, i) => {
          const y = 140 + i * 20;
          label(String(r.tf).toUpperCase(), 6, y, GREY);
          label(r.sub + " / 4", w * 0.3, y, r.sub >= 3 ? "#86efac" : r.sub <= 1 ? "#fda4af" : "#fcd9a0");
          label("RSI " + (r.rsi === null || r.rsi === undefined ? "—" : r.rsi.toFixed(1)), w * 0.55, y, TXT);
        });
      }
      return;
    }
    if (d.kind === "sizing") {
      const rows = [["Portfolio", 5000, "$5,000"], ["Risk budget (1%)", 50, "$50"],
        ["Position value (2% stop)", 2500, "$2,500"], ["Loss if stop hits", 50, "$50"]];
      const max = 5000;
      rows.forEach((r, i) => {
        const y = 30 + i * 46;
        label(r[0], 6, y, GREY);
        ctx.fillStyle = i === 2 ? ORANGE : "rgba(19,194,194,.7)";
        ctx.fillRect(6, y + 8, (w - 120) * Math.sqrt(r[1] / max), 16);
        label(r[2], 12 + (w - 120) * Math.sqrt(r[1] / max), y + 21, TXT);
      });
      label("Worked example · position = portfolio × risk % ÷ stop %", 6, h - 2, GREY);
      return;
    }
    /* candle-derived previews, per tool shape */
    const candles = d.candles, IND = window.FFT_IND || {};
    const closes = candles.map(c => c.close);
    const last = closes[closes.length - 1];
    if (id === "footprint") {
      const rows = candles.slice(-10);
      const rh = (h - 24) / rows.length;
      const maxV = Math.max(...rows.map(c => c.volume || 0), 0.01);
      rows.forEach((c, i) => {
        const y = 8 + i * rh;
        const buy = c.takerBuy !== null && c.takerBuy !== undefined
          ? Math.min(c.volume || 0, c.takerBuy) : (c.volume || 0) / 2;
        const sell = Math.max(0, (c.volume || 0) - buy);
        const bw = (w * 0.5) / maxV;
        ctx.fillStyle = "rgba(168,85,247,.8)";
        ctx.fillRect(w * 0.44 - sell * bw, y + 2, Math.max(1, sell * bw), rh - 5);
        ctx.fillStyle = "rgba(34,197,94,.8)";
        ctx.fillRect(w * 0.44, y + 2, Math.max(1, buy * bw), rh - 5);
        label(fmtPx(c.close), w * 0.40, y + rh - 6, TXT, "right");
        label(fmtQty(buy) + " / " + fmtQty(sell), w - 4, y + rh - 6, GREY, "right");
      });
      label("Bid × ask per candle · green buying, purple selling", 4, h - 2, GREY);
      return;
    }
    if (["volume-profile", "tpo", "confluence-zones"].includes(id)) {
      const lo = Math.min(...candles.map(c => c.low)), hi = Math.max(...candles.map(c => c.high));
      const bins = 22, vol = new Array(bins).fill(0);
      candles.forEach(c => {
        const i = Math.min(bins - 1, Math.max(0, Math.floor((c.close - lo) / (hi - lo || 1) * bins)));
        vol[i] += c.volume || 0;
      });
      const poc = vol.indexOf(Math.max(...vol));
      const max = Math.max(...vol) || 1, bh = (h - 26) / bins;
      for (let i = 0; i < bins; i++) {
        const y = 6 + (bins - 1 - i) * bh;
        const bw2 = (w - 190) * Math.sqrt(vol[i] / max);
        ctx.fillStyle = i === poc ? ORANGE : (Math.abs(i - poc) <= 4 ? "rgba(19,194,194,.8)" : "rgba(255,255,255,.20)");
        ctx.fillRect(76, y + 1, Math.max(2, bw2), Math.max(2, bh - 2));
        if (i % 7 === 0 || i === poc)
          label(fmtPx(lo + (hi - lo) * i / bins), 70, y + bh - 2, i === poc ? "#ffb17a" : GREY, "right");
        if (i === poc) label("POC " + fmtPx(lo + (hi - lo) * (poc + 0.5) / bins), 84 + bw2, y + bh - 2, "#ffb17a");
      }
      label(id === "tpo" ? "Time-at-price shape from live candles" :
        id === "confluence-zones" ? "Value shelves where zones stack" :
        "Volume by price · 15m candles, last 520 · POC in orange", 4, h - 2, GREY);
      return;
    }
    if (id === "fibonacci") {
      const hi = Math.max(...candles.map(c => c.high)), lo = Math.min(...candles.map(c => c.low));
      const ratios = [0, 0.382, 0.5, 0.618, 0.65, 0.786, 1];
      ratios.forEach((r, i) => {
        const price = hi - (hi - lo) * r;
        const y = 16 + (hi - price) / (hi - lo || 1) * (h - 44);
        ctx.strokeStyle = r === 0.618 || r === 0.65 ? ORANGE : "rgba(255,255,255,.25)";
        ctx.beginPath(); ctx.moveTo(76, y); ctx.lineTo(w - 90, y); ctx.stroke();
        label((r * 100).toFixed(1) + "%", 70, y + 3, r === 0.618 ? "#ffb17a" : GREY, "right");
        label("$" + fmtPx(price), w - 84, y + 3, TXT);
        void i;
      });
      label("Golden pocket 61.8–65% on the live swing", 4, h - 2, GREY);
      return;
    }
    /* wave previews: RSI checker, Cipher B, anchored VWAP */
    let series = null, series2 = null, lo2 = 0, hi2 = 100, caption = "";
    if (id === "cipher-b" && IND.cipherB) {
      const cb = IND.cipherB(candles);
      series = (cb.wt1 || []).filter(v => v !== null && isFinite(v));
      series2 = (cb.wt2 || []).filter(v => v !== null && isFinite(v));
      lo2 = -80; hi2 = 80; caption = "WaveTrend WT1/WT2 · dots beyond ±53";
    } else if (id === "anchored-vwap") {
      let pv = 0, vv = 0;
      series = candles.map(c => { pv += ((c.high + c.low + c.close) / 3) * (c.volume || 0);
        vv += c.volume || 0; return vv ? pv / vv : c.close; });
      series2 = closes;
      lo2 = Math.min(...series, ...closes); hi2 = Math.max(...series, ...closes);
      caption = "Price vs anchored VWAP (session-to-date)";
    } else if (IND.rsi) {
      series = IND.rsi(closes.slice(0, -1), 14).filter(v => v !== null && isFinite(v));
      caption = "RSI 14 · 1H closed candles · futures (matches RSI Checker C)";
    }
    if (!series || series.length < 5) { label("Preview unavailable", 6, 30, GREY); return; }
    const plot = { x: 44, y: 14, w: w - 60, h: h - 44 };
    const X = i => plot.x + plot.w * i / (series.length - 1);
    const Y = v => plot.y + plot.h - (v - lo2) / (hi2 - lo2 || 1) * plot.h;
    [lo2 + (hi2 - lo2) * 0.25, lo2 + (hi2 - lo2) * 0.5, lo2 + (hi2 - lo2) * 0.75].forEach(v => {
      ctx.strokeStyle = "rgba(255,255,255,.14)";
      ctx.beginPath(); ctx.moveTo(plot.x, Y(v)); ctx.lineTo(plot.x + plot.w, Y(v)); ctx.stroke();
      label(id === "anchored-vwap" ? fmtPx(v) : v.toFixed(0), plot.x - 6, Y(v) + 3, GREY, "right");
    });
    const line = (arr, color, width) => {
      ctx.strokeStyle = color; ctx.lineWidth = width || 2.2; ctx.beginPath();
      arr.forEach((v, i) => { const x = plot.x + plot.w * i / (arr.length - 1);
        i ? ctx.lineTo(x, Y(v)) : ctx.moveTo(x, Y(v)); });
      ctx.stroke(); ctx.lineWidth = 1;
    };
    if (series2 && series2.length > 4) line(series2, "rgba(255,122,26,.85)", 1.8);
    line(series, TEAL, 2.4);
    const lv = series[series.length - 1];
    ctx.fillStyle = TEAL;
    ctx.beginPath(); ctx.arc(X(series.length - 1), Y(lv), 4, 0, 7); ctx.fill();
    label(id === "anchored-vwap" ? "$" + fmtPx(last) : lv.toFixed(1),
      Math.min(w - 70, X(series.length - 1) - 8), Y(lv) - 10, TXT);
    label(caption, 4, h - 2, GREY);
  }
  function livePreview(id) {
    const cv = document.querySelector("canvas[data-preview-art]");
    const status = $("preview-status"), skel = $("preview-skel");
    if (!cv) return;
    let stopped = false;
    const tick = async () => {
      try {
        const d = await previewFetch(id);
        if (stopped || !document.body.contains(cv)) return;
        if (skel) skel.remove();
        cv.hidden = false;
        drawPreview(cv, id, d);
        if (status) {
          const clock = new Date().toLocaleTimeString("en-GB");
          status.textContent = d.example
            ? "Worked example · not live data"
            : d.stale ? "Cached · " + Math.max(1, Math.round((d.ageMs || 0) / 60000)) + "m old · reconnecting"
            : d.demo ? "Simulated · live feed unreachable"
            : "Live · updated " + clock;
          status.className = "preview-status " + (d.demo || d.example || d.stale ? "sim" : "live");
        }
      } catch (e) {
        if (status && !cv.hidden) status.textContent = "Reconnecting…";
        else if (status) status.textContent = "Connecting to live feed…";
      }
    };
    tick();
    const timer = setInterval(() => { if (!document.hidden) tick(); }, 15000);
    onCleanup(() => { stopped = true; clearInterval(timer); });
  }

  /* ---------- standalone pages (guides / about / compare / legal) ---------- */
  const P = () => window.FFT_PAGES || { GUIDES: [], COMPARES: [], PAGES: {} };
  const toolById = id => TOOLS.find(t => t.id === id);
  function pageShell(eyebrow, title, lead, bodyHtml) {
    view.innerHTML = `<div class="wrap">
      <div class="page-head"><span class="pill">${esc(eyebrow)}</span>
        <h1>${esc(title)}</h1><p class="lead">${esc(lead)}</p></div>
      ${bodyHtml}<div style="height:40px"></div></div>`;
    initReveal(view);
    window.scrollTo(0, 0);
  }
  function guidesIndex() {
    const guides = P().GUIDES;
    pageShell("Learn", "Guides", "Fourteen plain-English guides on order flow, profiles, " +
      "screening and sizing — each tied to the tool that draws it, each stating where the method breaks.",
      `<div class="filter-tabs" id="guide-filters" role="tablist" aria-label="Filter guides">
        ${["All", ...new Set(guides.map(g => g.topic || g.tag))].map((c, i) =>
          `<button role="tab" data-filter="${c}" class="${i === 0 ? "active" : ""}" aria-selected="${i === 0}">${c}<span class="cnt">${c === "All" ? guides.length : guides.filter(g => (g.topic || g.tag) === c).length}</span></button>`).join("")}
      </div>
      <div class="grid guides-grid" id="guides-grid" style="padding-bottom:20px">${guides.map((g, i) =>
        `<article class="card rv" data-tag="${esc(g.topic || g.tag)}" data-kind="${esc(g.tag)}" style="--d:${i % 3}">
          <div class="card-top"><span class="pill">${esc(g.topic || g.tag)}</span>
            <span class="small muted">${g.mins} min read</span></div>
          <h3>${esc(g.title)}</h3><p>${esc(g.short)}</p>
          <a class="open" href="#/guide/${g.slug}">Read the guide <span class="arr">→</span></a></article>`).join("")}
      </div>`);
    const gf = $("guide-filters");
    if (gf) gf.addEventListener("click", e => {
      const btn = e.target.closest("button[data-filter]"); if (!btn) return;
      gf.querySelectorAll("button").forEach(b => {
        b.classList.toggle("active", b === btn);
        b.setAttribute("aria-selected", String(b === btn));
      });
      const f = btn.getAttribute("data-filter");
      document.querySelectorAll("#guides-grid .card").forEach(card => {
        card.hidden = !(f === "All" || card.dataset.tag === f || card.dataset.kind === f);
        if (!card.hidden) card.classList.add("in");
      });
    });
  }
  function guidePage(g) {
    const tool = toolById(g.tool);
    const related = P().GUIDES.filter(x => x.slug !== g.slug)
      .sort((a, b) => ((b.tool === g.tool) - (a.tool === g.tool)) ||
        ((b.topic === g.topic) - (a.topic === g.topic))).slice(0, 3);
    view.innerHTML = `<div class="wrap"><div class="article-wrap">
      <div style="padding-top:40px"><a href="#/guides" class="crumb">← All guides</a></div>
      <div class="page-head article-head" style="padding-top:22px">
        <span class="pill">${esc(g.tag)}</span><h1>${esc(g.title)}</h1></div>
      <div class="byline"><span>By <a href="#/about">${esc(g.author || "Faizan Faisal")}</a></span><span>·</span>
        <span>Updated <time datetime="${esc(g.updated || "2027-01-02")}">2 January 2027</time></span><span>·</span>
        <span>${g.mins} min read</span><span>·</span><span>Educational, not financial advice</span></div>
      <div class="article">
        <div class="callout"><b>Short answer</b><p>${esc(g.short)}</p></div>
        <nav class="toc" aria-label="On this page"><b>On this page</b><ol>
          ${g.sections.map((sec, i) =>
            `<li><a href="#/guide/${g.slug}" data-toc="guide-sec-${i}">${esc(sec[0])}</a></li>`).join("")}
          <li><a href="#/guide/${g.slug}" data-toc="guide-check">Worked check</a></li>
          <li><a href="#/guide/${g.slug}" data-toc="guide-faq">Frequently asked questions</a></li>
        </ol></nav>
        ${g.sections.map((sec, i) => `<h2 id="guide-sec-${i}">${esc(sec[0])}</h2>` +
          sec[1].map(p => p.startsWith("- ")
            ? `<ul><li>${esc(p.slice(2))}</li></ul>` : `<p>${esc(p)}</p>`).join("")).join("")}
        <h2 id="guide-check">Worked check</h2>
        <div class="tablewrap"><table class="compare-table">
          <thead><tr><th>Step</th><th>What to record</th><th>Decision it informs</th></tr></thead>
          <tbody>
            <tr><td><b>1. Locate</b></td><td>The level or extreme the read depends on</td><td>Whether there is a trade location at all</td></tr>
            <tr><td><b>2. Confirm</b></td><td>${tool ? esc(tool.name) : "Tool"} read on a closed candle, not only live</td><td>Whether the signal survived confirmation</td></tr>
            <tr><td><b>3. Invalidate</b></td><td>The price or read that proves the idea wrong</td><td>Stop placement before entry</td></tr>
            <tr><td><b>4. Size</b></td><td>Risk % and stop distance</td><td>Position value from the sizing formula</td></tr>
          </tbody></table></div>
        ${tool ? `<div class="callout"><b>Try it live</b>
          <p>${esc(tool.name)} draws this read from public market data${tool.free ? " — free, no signup" : ""}.</p>
          <p style="margin-top:14px"><a class="btn small" href="#/tool/${tool.id}">Open ${esc(tool.name)}</a></p></div>` : ""}
        <h2 id="guide-faq">Frequently asked questions</h2>
        <div class="faq">${g.faq.map(([q, a]) =>
          `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div>
        <p class="small muted" style="margin-top:22px">Risk note: educational analytics only.
          Crypto and leveraged trading carry a high risk of loss, including your entire capital.</p>
      </div>
      <div class="author-box"><span class="builder-avatar" aria-hidden="true">FF</span>
        <div><b>Faizan Faisal</b>
        <p>Builder of ${esc(CFG.name)}. Guides state the method, where it breaks, and which
        live tool draws the read — corrections are published, not buried.</p>
        <p class="small"><a href="#/about">About</a> · <a href="#/corrections">Corrections policy</a></p></div></div>
      <section style="padding:40px 0 0"><span class="pill">Keep reading</span>
        <h2 style="font-size:clamp(24px,3vw,34px)">Related guides</h2>
        <div class="grid guides-grid">${related.map((r, i) =>
          `<article class="card rv" style="--d:${i}"><span class="pill">${esc(r.tag)}</span>
            <h3>${esc(r.title)}</h3><p>${esc(r.short)}</p>
            <a class="open" href="#/guide/${r.slug}">Read the guide <span class="arr">→</span></a></article>`).join("")}
        </div></section>
      <div style="height:40px"></div></div></div>`;
    initReveal(view);
    if (typeof IntersectionObserver !== "undefined") {
      const tocLinks = [...view.querySelectorAll("[data-toc]")];
      if (tocLinks[0]) tocLinks[0].classList.add("active");
      const io = new IntersectionObserver(es => {
        es.forEach(en => { if (en.isIntersecting) tocLinks.forEach(a =>
          a.classList.toggle("active", a.dataset.toc === en.target.id)); });
      }, { rootMargin: "-18% 0px -72% 0px" });
      view.querySelectorAll(".article h2[id]").forEach(h => io.observe(h));
      onCleanup(() => io.disconnect());
    }
    window.scrollTo(0, 0);
  }
  function simplePage(key) {
    const pg = P().PAGES[key]; if (!pg) return home();
    pageShell(pg.eyebrow, pg.title, pg.lead, `
      <div class="article">
        ${pg.sections.map(sec => `<h2>${esc(sec[0])}</h2><p>${esc(sec[1])}</p>`).join("")}
        ${pg.cta ? `<p style="margin-top:28px"><a class="btn" href="${pg.cta[0]}">${esc(pg.cta[1])}</a></p>` : ""}
      </div>`);
  }
  function compareIndex() {
    pageShell("Compare", "How FFT compares",
      "Honest comparisons, including where other platforms win. No affiliate ranking, no invented competitor pricing.",
      `<div class="grid guides-grid" style="padding-bottom:20px">${P().COMPARES.map((c, i) =>
        `<article class="card rv" style="--d:${i}"><span class="pill">Compare</span>
          <h3>${esc(c.title)}</h3><p>${esc(c.short)}</p>
          <a class="open" href="#/compare/${c.slug}">Read the comparison <span class="arr">→</span></a></article>`).join("")}
      </div>`);
  }
  function comparePage(c) {
    pageShell("Compare", c.title, c.short, `
      <div class="article" style="max-width:980px">
        <div class="tablewrap"><table class="compare-table">
          <thead><tr><th></th><th>${esc(CFG.name)}</th><th>Typical alternative</th></tr></thead>
          <tbody>${c.rows.map(r => `<tr><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td>${esc(r[2])}</td></tr>`).join("")}</tbody>
        </table></div>
        <div class="callout"><b>The honest summary</b><p>${esc(c.note)}</p></div>
        <p><a class="btn" href="#/tool/sector-screener">Try a free tool</a>
           <a class="btn ghost" href="#/compare">All comparisons</a></p>
        <p class="small muted" style="margin-top:18px">Comparison reflects the v${esc(CFG.version || "")} browser build;
          competitor features change — check their current docs before deciding.</p>
      </div>`);
  }

  /* ---------- auth pages + dashboard ---------- */
  function authPage(mode) {
    const signup = mode === "signup";
    const form = `
      <div class="auth-card"><form id="auth-form" novalidate>
        <span class="pill gated">${signup ? "Free account" : "Welcome back"}</span>
        <h2 class="auth-title">${signup ? "Unlock all 17 tools" : "Log in"}</h2>
        <p class="muted" style="line-height:1.7">${signup
          ? `Open your ${esc(CFG.partnerName)} account with referral code <b>${esc(CFG.referralCode)}</b>, then enter your UID here. We never ask for your password, API keys or funds — only the UID.`
          : "Log in with the email and password you signed up with on this device."}</p>
        <label for="auth-email">Email</label>
        <input type="email" id="auth-email" placeholder="you@example.com" autocomplete="email">
        <label for="auth-password">Password</label>
        <div class="pw-wrap">
          <input type="password" id="auth-password" placeholder="At least 6 characters"
            autocomplete="${signup ? "new-password" : "current-password"}">
          <button type="button" class="pw-toggle" id="auth-password-toggle"
            aria-label="Show password" aria-pressed="false">Show</button>
        </div>
        ${signup ? `<p class="small muted" style="margin-top:6px">Password rule: at least 6 characters. It never leaves this device.</p>
        <label for="auth-uid">${esc(CFG.partnerName)} UID</label>
        <input type="text" id="auth-uid" placeholder="e.g. 123456789" autocomplete="off">
        <label class="terms-row"><input type="checkbox" id="auth-terms">
          <span>I agree to the <a href="#/disclaimer">risk disclaimer</a> and
          <a href="#/privacy">privacy notes</a>, and understand this is educational
          analytics, not financial advice.</span></label>` : ""}
        <button class="btn" id="auth-submit" type="submit">${signup ? "Create account & unlock" : "Log in & unlock"}</button>
        </form>
        ${signup ? "" : `<div class="auth-row">
          <a href="#/login" id="auth-forgot">Forgot password?</a>
          <span class="small muted">Reset uses your UID, on this device</span></div>
        <form id="auth-reset" hidden>
          <label for="reset-uid">${esc(CFG.partnerName)} UID on the account</label>
          <input type="text" id="reset-uid" placeholder="e.g. 123456789" autocomplete="off">
          <label for="reset-password">New password</label>
          <div class="pw-wrap">
            <input type="password" id="reset-password" placeholder="At least 6 characters" autocomplete="new-password">
            <button type="button" class="pw-toggle" id="reset-password-toggle" aria-label="Show password" aria-pressed="false">Show</button>
          </div>
          <button class="btn ghost" id="reset-submit" type="submit" style="width:100%;margin-top:16px">Set new password</button>
          <p class="small muted" style="margin-top:10px;line-height:1.65">Your account lives on this
            device, so there is no reset email — confirm the UID you signed up with and choose a
            new password here.</p>
        </form>`}
        <p class="small" id="auth-msg" role="status" style="margin-top:14px;color:var(--amber)"></p>
        <p class="small muted" style="margin-top:10px;line-height:1.65">Your account and session are
          stored on this device. We never ask for your exchange password, API keys or funds.</p>
        <p class="small" style="margin-top:14px">${signup
          ? `Already have an account? <a href="#/login">Log in</a>`
          : `New here? <a href="#/signup">Create a free account</a>`}</p>
      </div>`;
    view.innerHTML = signup
      ? `<div class="wrap"><div class="auth-split">
          <div>
            <span class="pill free">17 tools · 3 without signup</span>
            <h1>Read the market <span class="orange">the way size reads it</span></h1>
            <p class="lead" style="color:var(--muted);font-size:18px;line-height:1.7;max-width:560px">
              Order flow, profiles, screeners and confluence in one browser terminal.
              No install, no API keys, no card.</p>
            <div class="steps three" style="margin-top:30px">
              <div class="card step"><div class="num">1</div><h3>Join ${esc(CFG.partnerName)}</h3>
                <p>${partnerLive ? `Open your account through our link with code <b>${esc(CFG.referralCode)}</b>.` : "Use your partner-exchange account — no password, API keys or funds are ever asked for."}</p></div>
              <div class="card step"><div class="num">2</div><h3>Copy your UID</h3>
                <p>It sits in your ${esc(CFG.partnerName)} profile — a public account number, not a password.</p></div>
              <div class="card step"><div class="num">3</div><h3>Unlock here</h3>
                <p>Enter the UID and every tool opens, free.</p></div>
            </div>
            ${/^https?:/.test(CFG.partnerUrl || "") ? `<p style="margin-top:22px">${partnerCta("btn")}</p>` : ""}
            <ul class="auth-checks">
              <li>All 17 tools, no paid plan, no trial clock</li>
              <li>Public market data only — nothing places orders</li>
              <li>Never asks for passwords, API keys or funds</li>
              <li>Simulated data always labeled when a feed is unreachable</li>
            </ul>
          </div>
          ${form}
        </div></div>`
      : `<div class="wrap"><div class="login-shell">
          <p style="text-align:center;margin-bottom:20px">
            <span class="logo-mark">fft.</span>
            <span class="pill" style="margin-left:10px">${esc(CFG.name)}</span></p>
          ${form}
        </div></div>`;
    $("auth-form").addEventListener("submit", e => {
      e.preventDefault();
      if (signup && !$("auth-terms").checked) {
        $("auth-msg").textContent = "Please accept the risk disclaimer and privacy notes to continue.";
        return;
      }
      doAuth(mode, $("auth-email").value,
        ($("auth-uid") || {}).value, $("auth-password").value, $("auth-msg"),
        () => { location.hash = "#/dashboard"; });
    });
    wirePwToggle("auth-password-toggle", "auth-password");
    wirePwToggle("reset-password-toggle", "reset-password");
    const forgotLink = $("auth-forgot"), resetBox = $("auth-reset");
    const openReset = () => { if (resetBox) { resetBox.hidden = false;
      const u = $("reset-uid"); if (u) u.focus(); } };
    if (forgotLink) forgotLink.onclick = e => { e.preventDefault(); openReset(); };
    let wantForgot = false;
    try { wantForgot = sessionStorage.getItem("fft_forgot") === "1";
      sessionStorage.removeItem("fft_forgot"); } catch (e) {}
    if (wantForgot && !signup) openReset();
    const resetSubmit = $("reset-submit");
    if (resetSubmit) resetBox.addEventListener("submit", e => {
      e.preventDefault();
      const msg = $("auth-msg");
      const email = String($("auth-email").value || "").trim().toLowerCase();
      const uid = String($("reset-uid").value || "").trim();
      const pass = String($("reset-password").value || "");
      let users = {};
      try { users = JSON.parse(localStorage.getItem("fft_users") || "{}"); } catch (e) {}
      if (!users[email]) { msg.textContent = "No account found for this email on this device — sign up first."; return; }
      if (users[email].uid !== uid) { msg.textContent = "That UID does not match this account."; return; }
      if (pass.length < 6) { msg.textContent = "Please enter a password of at least 6 characters."; return; }
      users[email].pass = passHash(email, pass);
      localStorage.setItem("fft_users", JSON.stringify(users));
      msg.textContent = "Password updated — log in with your new password.";
      if (resetBox) resetBox.hidden = true;
      $("auth-password").value = "";
      $("auth-password").focus();
    });
    window.scrollTo(0, 0);
  }
  function dashboardPage() {
    const s = session();
    if (!s && !unlocked()) { location.hash = "#/signup"; return; }
    const hour = new Date().getHours();
    const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
    const name = s ? s.email.split("@")[0] : "trader";
    const majors = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT"];
    view.innerHTML = `<div class="wrap">
      <div class="page-head"><span class="pill free">${s ? "Free account" : "Full access"}</span>
        <h1>${greet}, ${esc(name)}</h1>
        <p class="lead" id="dash-lead">Perpetual majors, all 17 tools, one terminal. Press
          <b>Ctrl/⌘ K</b> to jump anywhere.</p></div>
      <div class="dash-grid" id="dash-prices">
        ${majors.map(sym => `<div class="card dash-price" data-sym="${sym}">
          <span class="pill">${sym.replace(/USDT$/, "")} / USDT perp</span>
          <b class="dp-px">—</b><span class="dp-ch muted small">connecting…</span>
          <canvas class="spark" width="192" height="68" aria-hidden="true"></canvas></div>`).join("")}
      </div>
      <section style="padding:56px 0 0"><span class="pill">The toolkit</span>
        <h2 style="font-size:clamp(26px,3.6vw,40px)">All 17 tools</h2>
        <div class="grid">${orderedTools().map((t, i) => toolCard(t, i, false, true)).join("")}</div>
      </section>
      <p style="margin:34px 0 10px;display:flex;gap:12px;flex-wrap:wrap">
        <button class="btn ghost" id="dash-logout">Log out</button>
        <a class="btn ghost" href="#/guides">Guides</a></p>
      <div style="height:30px"></div></div>`;
    $("dash-logout").onclick = logout;
    initReveal(view);
    window.scrollTo(0, 0);
    const history = {};
    const tick = async () => {
      if (!A.tickerStrip) return;
      let rows = null;
      try { rows = await A.tickerStrip(majors); } catch (e) {}
      if (!rows) return;
      const lead = $("dash-lead");
      if (lead) lead.innerHTML = (rows.demo
        ? "Simulated perpetual majors (live feed unreachable), all 17 tools, one terminal. Press "
        : rows.stale
          ? "Stale perpetual majors (last good " + Math.max(1, Math.round((rows.ageMs || 0) / 1000)) + "s ago), all 17 tools, one terminal. Press "
          : "Live perpetual majors, all 17 tools, one terminal. Press ") +
        "<b>Ctrl/⌘ K</b> to jump anywhere.";
      rows.forEach(t => {
        const card = view.querySelector(`.dash-price[data-sym="${t.symbol}"]`);
        if (!card) return;
        const px = card.querySelector(".dp-px"), ch = card.querySelector(".dp-ch");
        const prev = parseFloat(px.dataset.v || "0");
        px.textContent = fmtPx(+t.lastPrice); px.dataset.v = t.lastPrice;
        if (prev && prev !== +t.lastPrice) flash(px, +t.lastPrice - prev);
        const c = +t.priceChangePercent;
        ch.textContent = (isFinite(c) ? pct(c) : "—") + " · 24h";
        ch.className = "dp-ch small " + (c >= 0 ? "pos" : "neg");
        const hist = history[t.symbol] = (history[t.symbol] || []).concat(+t.lastPrice).slice(-40);
        const cv = card.querySelector("canvas.spark");
        if (cv && hist.length > 1) {
          const ctx = cv.getContext("2d"), w = cv.width, h = cv.height;
          const lo = Math.min(...hist), hi = Math.max(...hist), rng = hi - lo || 1;
          ctx.clearRect(0, 0, w, h);
          ctx.strokeStyle = c >= 0 ? "#22c55e" : "#f43f5e"; ctx.lineWidth = 2.4;
          ctx.beginPath();
          hist.forEach((v, i) => {
            const x = i / (hist.length - 1) * (w - 6) + 3;
            const y = h - 6 - (v - lo) / rng * (h - 12);
            i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          });
          ctx.stroke();
        }
      });
    };
    tick();
    const timer = setInterval(() => { if (!document.hidden) tick(); }, 15000);
    onCleanup(() => clearInterval(timer));
  }

  /* ---------- router ---------- */
  const setTitle = (t, desc) => {
    document.title = t ? t + " — " + CFG.name
      : CFG.name + " — Crypto Order Flow Terminal";
    const description = desc ||
      "Browser-based crypto trading terminal: order flow, footprint charts, volume profile, TPO, screeners and confluence tools. 17 tools, 3 free without signup, the rest free with a partner-exchange account.";
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute("content", description);
    const ogT = document.querySelector('meta[property="og:title"]');
    if (ogT) ogT.setAttribute("content", document.title);
    const ogD = document.querySelector('meta[property="og:description"]');
    if (ogD) ogD.setAttribute("content", description);
  };
  function notFound(what) {
    setTitle("Page not found");
    view.innerHTML = `<div class="wrap"><div class="notfound">
      <div class="code" aria-hidden="true">404</div>
      <h1>That page is not on the book</h1>
      <p>${esc(what || "The link you followed does not match any tool, guide or page here.")}
        The terminal itself is one click away.</p>
      <p style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">
        <a class="btn" href="#/">Back to homepage</a>
        <a class="btn ghost" href="#tools">Browse all 17 tools</a>
        <a class="btn ghost" href="#/tool/sector-screener">Try a free tool</a></p>
    </div></div>`;
    window.scrollTo(0, 0);
  }
  function route() {
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    runCleanups();
    if (window.__fftHeatTimer) { clearInterval(window.__fftHeatTimer); window.__fftHeatTimer = null; }
    if (window.__fftLiqClose) { try { window.__fftLiqClose(); } catch (e) {} window.__fftLiqClose = null; }
    closeMobileNav(); closePalette();
    const rawHash = location.hash || "#/";
    const qAt = rawHash.indexOf("?");
    const hash = (qAt >= 0 ? rawHash.slice(0, qAt) : rawHash).replace(/\/$/, "") || "#";
    const routeQuery = new URLSearchParams(qAt >= 0 ? rawHash.slice(qAt + 1) : "");
    let m;
    if ((m = hash.match(/^#\/feature\/([\w-]+)$/))) {
      const tool = TOOLS.find(t => t.id === m[1]);
      if (tool) { setTitle(tool.name, tool.desc); return featurePage(tool); }
      return notFound("No tool matches \"" + m[1] + "\".");
    }
    if ((m = hash.match(/^#\/tool\/([\w-]+)$/))) {
      const tool = TOOLS.find(t => t.id === m[1]);
      if (tool) {
        setTitle(tool.name, tool.desc);
        /* Gated + locked: feature page is the lock screen. */
        if (!tool.free && !unlocked()) return featurePage(tool);
        return toolPage(tool, { symbol: routeQuery.get("symbol"),
          tf: routeQuery.get("tf") });
      }
      return notFound("No tool matches \"" + m[1] + "\".");
    }
    if (hash === "#/guides") { setTitle("Guides"); return guidesIndex(); }
    if ((m = hash.match(/^#\/guide\/([\w-]+)$/))) {
      const g = P().GUIDES.find(x => x.slug === m[1]);
      if (g) { setTitle(g.title, g.short); return guidePage(g); }
      return notFound("No guide matches \"" + m[1] + "\".");
    }
    if (hash === "#/compare") { setTitle("Compare"); return compareIndex(); }
    if ((m = hash.match(/^#\/compare\/([\w-]+)$/))) {
      const c = P().COMPARES.find(x => x.slug === m[1]);
      if (c) { setTitle(c.title, c.short); return comparePage(c); }
      return notFound("No comparison matches \"" + m[1] + "\".");
    }
    if (["#/about", "#/contact", "#/disclaimer", "#/privacy", "#/corrections"].includes(hash)) {
      const pg = P().PAGES[hash.slice(2)];
      setTitle(pg ? pg.title : hash.slice(2));
      return simplePage(hash.slice(2));
    }
    if (hash === "#/login") { setTitle("Log in"); return authPage("login"); }
    if (hash === "#/signup") { setTitle("Create free account"); return authPage("signup"); }
    if (hash === "#/dashboard") { setTitle("Dashboard"); return dashboardPage(); }
    const anchor = hash.replace("#", "");
    const ANCHORS = ["tools", "order-flow", "how", "partner", "community",
      "guides", "faq", "verification"];
    if (anchor && anchor !== "/" && !ANCHORS.includes(anchor))
      return notFound();
    setTitle(null);
    home();
    if (anchor && anchor !== "/") {
      const el = document.getElementById(anchor);
      if (el) setTimeout(() => el.scrollIntoView(), 30);
      else window.scrollTo(0, 0);
    } else window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", route);
  route();
})();
