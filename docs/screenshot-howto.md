# Screenshot / visual-QA howto — Faizan Faisal Trades

Headless-Chrome screenshots of every view, for v4 (and later) visual QA.
No system Chrome/Chromium exists on this VM; the working route is
**Puppeteer with its bundled Chrome for Testing**, installed under `tools/`
(kept out of the site root / `assets/`).

## One-time setup (already done on this VM)

```bash
cd ~/workspace/projects/faizan-flow-terminal/tools
npm install puppeteer --no-fund --no-audit   # ~1 min; browser lands in ~/.cache/puppeteer (~714 MB)
```

Verified 2027-01-01: puppeteer 26.3.0, Chrome for Testing 160.0.8195.19, node v24.22.1.
`tools/node_modules/` is gitignored (`tools/.gitignore`); `package.json` + `package-lock.json`
are the reproducible record. On a fresh VM, `npm install` in `tools/` restores everything.

## Run (all 22 views)

```bash
cd ~/workspace/projects/faizan-flow-terminal
node tools/screenshot.mjs
```

The script serves the project itself (`python3 -m http.server 8765 --bind 127.0.0.1`,
spawned and killed by the script) unless a server is already up or `BASE_URL` is set:

```bash
# explicit server, as used for the v3 run:
python3 -m http.server 8765 --bind 127.0.0.1 &          # from project root
BASE_URL=http://127.0.0.1:8765 node tools/screenshot.mjs

# v4 output dir / subset / slower data:
OUT_DIR=docs/screenshots-v4 node tools/screenshot.mjs
ONLY=home,order-flow,footprint node tools/screenshot.mjs
WAIT_MS=2000 TOOL_TIMEOUT_MS=45000 node tools/screenshot.mjs
# against the live site instead of local files:
BASE_URL=https://faizanfaisal55.github.io/faizanfaisal.trade node tools/screenshot.mjs
```

Full run took ~60 s on this VM. Exit code 0 and one log line per view on success.

## What it captures

Script: `tools/screenshot.mjs`. Output default `docs/screenshots-v3/`:

- `00-home-desktop-1440.png` (1440×1000) + `00-home-mobile-390.png` (390×844 CSS, DSF 2 → 780px PNG)
- `01-…` … `17-…-desktop-1440.png` — all 17 tools at `#/tool/<id>`:
  sector-screener, confluence-dashboard, position-size (free), order-flow, footprint,
  volume-profile, tpo, rsi-screener, futures-screener, trend-screener, confluence-zones,
  anchored-vwap, fibonacci, coin-report, signals, rsi-checker, cipher-b
- `mobile-<id>-390.png` — the 3 free tools at mobile width
- a `-full.png` full-page twin for every view, plus `manifest.json`

Gated tools are unlocked with the app's own demo-unlock state
(`localStorage.setItem("fft_unlocked","1")`, see `assets/app.js`), set before a reload
so the hash route renders unlocked — no lock overlays in the shots.

Per view the script waits until `#tool-body` has real content and no `.loading`
(home: hero KPIs filled), max `TOOL_TIMEOUT_MS` (30 s), then settles `WAIT_MS` (900 ms).
`manifest.json` records per view: wait result, page height, horizontal overflow
(`scrollWidth > innerWidth`), lock-overlay presence, demo-banner presence,
console errors and failed requests. Check `overflowX`/`locked`/`waited` there first.

## Caveats on this VM (important when reading the shots)

- The VM proxy blocks `fonts.googleapis.com` and the exchange APIs
  (`api.binance.com`, `www.okx.com`, `wss://fstream.binance.com`, …) with
  `ERR_TUNNEL_CONNECTION_FAILED` — visible in `manifest.json: failedRequests`.
  So screenshots use **fallback system fonts** (not Inter / Space Grotesk / JetBrains Mono)
  and **demo data** (the amber "demo data" banner on 16/22 views). Layout, spacing and
  chart geometry are representative; typography and every number are not.
- Demo numbers are seeded per tool/timeframe, so prices disagree between tools
  (e.g. BTC 88,416 home vs 101,524 coin-report vs 109,966 anchored-vwap in the v3 run).
  Don't QA data accuracy from these shots; do QA empty/zero states, which is exactly
  what a region-blocked real user would also see.
- For true-font / live-data shots, run the same script on a machine with open egress,
  or point `BASE_URL` at the live site from such a machine.

## Troubleshooting

- `local http.server did not come up` — port 8765 busy: `PORT=8899 node tools/screenshot.mjs`.
- A view logs `TIMEOUT waiting for data` — tool never left `.loading`; the PNG still
  shows whatever rendered. Raise `TOOL_TIMEOUT_MS` or check `failedRequests`.
- Chrome fails to launch as root / in container — the script already passes
  `--no-sandbox --disable-dev-shm-usage --disable-gpu`.
- New tool added to `assets/tools.js`? Add its id to the `TOOLS` array in
  `tools/screenshot.mjs` (order = numbering) and re-run.
