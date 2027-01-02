#!/usr/bin/env node
/**
 * Visual-QA screenshots for Faizan Faisal Trades.
 *
 * Usage:
 *   node tools/screenshot.mjs                 # spawns python http.server itself
 *   BASE_URL=http://127.0.0.1:8765 node tools/screenshot.mjs
 *   OUT_DIR=docs/screenshots-v4 node tools/screenshot.mjs
 *   ONLY=home,order-flow,footprint node tools/screenshot.mjs   # subset by id
 *
 * Env: BASE_URL (skip spawning server), PORT (default 8765),
 *      OUT_DIR (default docs/screenshots-v3, relative to project root),
 *      WAIT_MS (extra settle time after load, default 900),
 *      TOOL_TIMEOUT_MS (per-tool data wait, default 30000)
 *
 * Gated tools are unlocked via the demo-unlock state the app itself uses:
 * localStorage fft_unlocked=1 (see assets/app.js demo-unlock handler).
 * Writes viewport PNG + full-page PNG per view and manifest.json with
 * console errors, horizontal-overflow and lock/demo state per shot.
 */
import puppeteer from "puppeteer";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = process.env.PORT || "8765";
const BASE = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/$/, "");
const OUT = path.resolve(projectRoot, process.env.OUT_DIR || "docs/screenshots-v3");
const WAIT_MS = +(process.env.WAIT_MS || 900);
const TOOL_TIMEOUT_MS = +(process.env.TOOL_TIMEOUT_MS || 30000);
const ONLY = (process.env.ONLY || "").split(",").map(s => s.trim()).filter(Boolean);

// Exact ids from assets/tools.js (3 free + 14 gated = 17).
const TOOLS = [
  "sector-screener", "confluence-dashboard", "position-size", // free
  "order-flow", "footprint", "volume-profile", "tpo", "rsi-screener",
  "futures-screener", "trend-screener", "confluence-zones", "anchored-vwap",
  "fibonacci", "coin-report", "signals", "rsi-checker", "cipher-b",
];
const FREE = TOOLS.slice(0, 3);
const DESKTOP = { width: 1440, height: 1000, deviceScaleFactor: 1 };
const MOBILE = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function serverUp() {
  try { return (await fetch(BASE + "/index.html")).ok; } catch { return false; }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  let server = null;
  if (!process.env.BASE_URL && !(await serverUp())) {
    server = spawn("python3", ["-m", "http.server", PORT, "--bind", "127.0.0.1"],
      { cwd: projectRoot, stdio: "ignore" });
    for (let i = 0; i < 50 && !(await serverUp()); i++) await sleep(200);
    if (!(await serverUp())) throw new Error("local http.server did not come up on " + BASE);
    console.log("serving", projectRoot, "at", BASE);
  }

  const browser = await puppeteer.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"],
  });
  const manifest = [];
  try {
    const page = await browser.newPage();
    let errors = [], failed = [];
    page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", e => errors.push("pageerror: " + e.message));
    page.on("requestfailed", r => failed.push(r.url().slice(0, 140) + " :: " + (r.failure()?.errorText || "")));

    async function shot(name, hash, viewport, waitFn) {
      if (ONLY.length && !ONLY.some(o => name.includes(o))) return;
      errors = []; failed = [];
      await page.setViewport(viewport);
      // Fresh navigation per shot so each tool's render + timers start clean.
      await page.goto(BASE + "/index.html" + hash, { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.evaluate(() => localStorage.setItem("fft_unlocked", "1"));
      // Hash may already match (no hashchange); force route re-run via reload.
      await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
      let waited = "ok";
      try { await page.waitForFunction(waitFn, { timeout: TOOL_TIMEOUT_MS, polling: 300 }); }
      catch { waited = "TIMEOUT waiting for data"; }
      await sleep(WAIT_MS);
      // Scroll through so IntersectionObserver reveals fire, then back
      // to top for the viewport shot (v4.2 reveal-on-scroll).
      await page.evaluate(async () => {
        const H = document.documentElement.scrollHeight;
        for (let y = 0; y < H; y += innerHeight * 0.8) {
          scrollTo({ top: y, behavior: "instant" });
          await new Promise(r => setTimeout(r, 90));
        }
        scrollTo({ top: 0, behavior: "instant" });
        await new Promise(r => setTimeout(r, 350));
      });
      const info = await page.evaluate(() => ({
        title: document.title,
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        pageH: document.documentElement.scrollHeight,
        locked: !!document.querySelector(".lockoverlay"),
        demoBanner: !!document.querySelector(".banner.show"),
        bodyText: (document.getElementById("tool-body")?.innerText || "").slice(0, 160),
      }));
      const file = path.join(OUT, name + ".png");
      const fullFile = path.join(OUT, name + "-full.png");
      await page.screenshot({ path: file });
      await page.screenshot({ path: fullFile, fullPage: true });
      const rec = { name, hash, viewport: viewport.width, waited, ...info,
        overflowX: info.scrollW > info.innerW + 1, consoleErrors: [...new Set(errors)].slice(0, 8),
        failedRequests: [...new Set(failed)].slice(0, 12) };
      manifest.push(rec);
      console.log(`${name}: ${waited} locked=${info.locked} demo=${info.demoBanner} ` +
        `overflowX=${rec.overflowX} (${info.scrollW}/${info.innerW}) h=${info.pageH} errors=${rec.consoleErrors.length}`);
    }

    const toolReady = () => {
      const b = document.getElementById("tool-body");
      return b && !b.querySelector(".loading") && b.innerText.trim().length > 40;
    };
    const homeReady = () => {
      const k = document.querySelector('[data-kpi="0"]');
      return !!k && k.innerText.trim() !== "—" && k.innerText.trim() !== "";
    };

    await shot("00-home-desktop-1440", "#/", DESKTOP, homeReady);
    await shot("00-home-mobile-390", "#/", MOBILE, homeReady);
    let i = 0;
    for (const id of TOOLS) {
      i++;
      await shot(`${String(i).padStart(2, "0")}-${id}-desktop-1440`, `#/tool/${id}`, DESKTOP, toolReady);
    }
    for (const id of TOOLS) {
      await shot(`mobile-${id}-390`, `#/tool/${id}`, MOBILE, toolReady);
    }
    await shot("18-feature-order-flow-desktop-1440", "#/feature/order-flow", DESKTOP,
      () => document.body.innerText.toLowerCase().includes("what it shows"));
    await shot("18b-feature-sector-desktop-1440", "#/feature/sector-screener", DESKTOP,
      () => document.body.innerText.includes("Open Sector Screener"));
    await shot("18-guides-desktop-1440", "#/guides", DESKTOP,
      () => document.body.innerText.includes("Order flow, delta"));
    await shot("19-guide-footprint-desktop-1440", "#/guide/footprint-chart", DESKTOP,
      () => document.body.innerText.toLowerCase().includes("short answer"));
    await shot("20-about-desktop-1440", "#/about", DESKTOP,
      () => document.body.innerText.toLowerCase().includes("why it exists"));
    await shot("21-compare-desktop-1440", "#/compare/charting-platforms", DESKTOP,
      () => document.body.innerText.toLowerCase().includes("honest summary"));
    await shot("22-signup-desktop-1440", "#/signup", DESKTOP,
      () => document.body.innerText.toLowerCase().includes("unlock all 17"));
    await shot("23-dashboard-desktop-1440", "#/dashboard", DESKTOP,
      () => document.body.innerText.toLowerCase().includes("all 17 tools"));
    await shot("mobile-guides-390", "#/guides", MOBILE,
      () => document.body.innerText.includes("Order flow, delta"));
  } finally {
    await browser.close();
    if (server) server.kill();
  }
  await writeFile(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`\n${manifest.length} views -> ${OUT} (viewport + -full PNG each, manifest.json)`);
}

main().catch(e => { console.error(e); process.exit(1); });
