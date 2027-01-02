# Reference visual analysis (live browser, 2027-01-02 ~17:36-17:45 PKT, 1920x743)

## Hero background — why it is smooth
- Full-bleed 3D voxel/bar terrain, dense grid of rectangular columns, low oblique camera.
- Height-mapped color ramp: low deep navy/indigo -> royal blue -> cyan/teal -> cream/pale yellow -> tallest saturated orange + pale grey-pink; pink/magenta specular tops mid-frame. Upper third pure black; distant terrain fades into black fog (no hard horizon). Left darker under headline (dark scrim), right brighter tall orange/cream.
- MOTION: continuously animated, autonomous. Camera flies/pans slowly forward+sideways in continuous loop (distant hills become foreground columns; orange columns sweep in from right within ~12s). Columns undulate subtly. NOT data-driven, NO mouse reaction, scrolls with page (at most slight parallax).
- Smoothness: small even frame steps, 60fps feel, constant velocity, no easing pulses/stutter. Likely one instanced-mesh draw (thousands of boxes). Text paints first on black, terrain fades in async, no layout shift.
- Rebuild: single canvas, instanced boxes (or efficient canvas equivalent), heightmap noise, height color ramp navy->blue->cyan->cream->orange, black fog, slow constant camera drift, no per-frame state churn, no mouse/scroll listeners.

## Global system
- Near-black bg (#050505-ish). Marketing type: heavy condensed grotesk ALL-CAPS, off-white #f2ede4, one phrase orange outline or solid orange; body sans grey #9a9a9a 17-19px/1.6. Data UI: monospace 11-14px letter-spaced uppercase labels.
- Accent orange ~#ff7a1a primary; cyan/teal, green/red data only.
- Content max ~1500px, ~90px side margins. Section padding 140-200px (airy).
- 2-3px scroll-progress bar top, cyan->orange gradient. Custom cursor ring on marketing pages (expands to pale disc over interactive); normal cursor in apps/forms.

## Homepage order
1. Floating pill nav inset ~90px, ~70px tall, translucent blur, hairline, fully rounded. Logo left, center links (Tools/Order flow/How it works/Accuracy/FAQ/Learn, active orange underline), right Discord pill + Log in + orange Get started. Sticky.
2. Hero: mono eyebrow, H1 ~110px 4 lines tight leading (off-white / off-white / outline / solid orange), sub ~20px grey max 640px, orange pill + ghost pill buttons ~56px, partner chip right edge, bottom-left 4 stats hairline-divided big mono ~44px count-up on view, bottom-right huge orange circle ~190px with rotating circular text overlapping hero/terminal boundary.
3. Terminal preview panel: rounded ~24px, hairline, live BTCUSDT Bybit widget, mono header + green LIVE dot, stat row (last price 1-decimal, funding, 24h volume, spread), 2-col bid/ask ladder green/red with depth bars, Mid divider, bids%/asks% split bar, caption refresh 2.5s. Two floating mini-chips above panel (depth %, OI).
4. Marquee: giant outlined scrolling text ~90px hollow low-opacity, linear loop.
5. Ticker: mono single row 10 coins price+% duplicated loop, continuous.
6. Toolkit: eyebrow, H2 ~64px 2 lines (part outline-orange), category tab pills with counts (All 17 / Order flow & volume 4 / Screeners 4 / Levels 3 / Signals 5 / Risk 1), 3-col grid gap 24px, cards #0d0d0d 20px radius hairline ~28px padding: orange mono badge + arrow top, icon tile, title ~24px, 2-line desc ~15px, tag chips bottom. Hover border orange, icon tilt. Reveal fade+rise staggered.
7. Partner panel: orange radial glow + orbit rings, eyebrow, H2 with partner logo inline, 3 numbered steps columns, orange + ghost buttons, small print.
8. Order flow feature: 2-col, left H2 + 6 feature rows hairline dividers + 2 buttons; right live depth ladder panel with ticking clock.
9. How it works: centered, 4 cols huge outline numerals 01-04, title ~22px, grey text, mono tool list, hairline top.
10. Volume profile & TPO: mirrored 2-col, left horizontal VP chart (orange POC bar labeled, cyan VA, dark outside, price axis, legend), right H2 + 4 feature rows + button. Bars grow on reveal.
11. Accuracy: 4 stat cards, huge mono count-up numbers, title, explanation, orange->cyan gradient underline, mono footnote.
12. Screeners: 2-col, left text+buttons, right live RSI mini-table (symbol/RSI/signal, 5 rows, footer + clock).
13. Why one terminal: 2 contrast panels, red X rows vs green check rows, right panel orange border/glow.
14. Community: stat chips (Discord online live, members), circular founder photo, blurb, orange Discord button. (Ours: adapt without copying person/photo.)
15. Guides: 3x2 cards (mono tag, title ~20px, excerpt, read time), all-guides link.
16. FAQ: centered, accordion max ~1150px, 8 Qs ~20px semibold, circular +/- button, hairlines, first open, smooth height animation.
17. Final CTA: huge H2, 2 buttons, centered, lots of black.
18. Footer 5 cols: brand+blurb+Discord, link columns (free 3 / order flow & levels 7 / screeners & signals 7 / company), mono orange/grey heads, links ~15px grey hover white, long mono disclaimer, copyright.

## Tools structure (important discovery)
- Tool cards open marketing feature pages /features/<slug>, NOT the app. Free tools: orange "Open <tool>" -> app at /<slug>. Gated: no open button, only Create free account + Try a free tool — that page IS the lock screen. No blurred teaser.
- Feature template: pill nav, breadcrumb, orange mono badge, H1 56-64px caps two-tone, grey para, CTA row, right live preview widget (when present), 3 stat blocks, long-form H2 sections + FAQ accordion, footer.
- Free apps chrome: slimmer pill nav (logo, 3 free tools only, Discord, orange-outline Log in, active orange), flat black, mono everywhere, orange accent, hairline panels, pill toggles, dense tables.
- Sector Screener app: H1 ~40px white/orange + orange rule, subtitle, chips, controls (Spot/Futures, Median/Cap-weighted, TF pills 1H/4H/24H, search, orange SCANNING button + progress), summary chips, majors strip, table panel rows ~56px (rank, sector, coins, 1H/4H/24H %, breadth tick bar, leader). Their loading is rough: progressive "…" rows, re-sort live, still SCANNING after 90s, Updated never fills — beat this, do not copy the bug.
- Confluence Dashboard: symbol chips+search, big mono price ~34px ticks, 24H H/L + change pill (theirs stuck "—" — beat it), verdict huge score + BEARISH red + 20-segment bar, table 5 TF rows x Trend/OBV/RSI/VWAP cell pills + row score, explanation+FAQ below app.
- Position Size Calculator: centered card ~760px 24px radius, H1 orange second line, byline mono, 3 stacked fields mono labels dark inputs ~56px, full orange button, instant result, formula disclosure. Sparse.
- Gated previews: Order Flow depth ladder; Advanced OF footprint ladder; VP chart POC/VAH/VAL; TPO preview WRONG (VP widget stuck LOADING); RSI extremes table; Futures NO preview; Trend table; Zones graded ladder; VWAP levels; Fibonacci NO preview; Coin Report verdict panel; Signals card entry/SL/TP; RSI Checker TF grid; Cipher B WaveTrend/dot panel.

## Guides / auth
- /learn: eyebrow, H1 two-tone ~64px, category pills, 14 cards 3-col.
- Article: centered ~760px, breadcrumb, tag+read mono, H1 ~48px sentence case, author/date, body 18px/1.75, H2 ~30px, dark mono tables/callouts, orange links, related cards + CTA. No sidebar/TOC.
- No standalone partner page; funnel = homepage partner section + signup steps.
- Signup split: left 55% marketing (H1 two-tone, 3-step UID instructions, checklist), right 45% form card 24px radius (email/password/UID, orange button, small print, login link), minimal header no pill nav.
- Login: centered card ~560px black, faint terrain ghost bottom, orange mono brand, H1 ~36px, email+password, orange button glow, signup link. No forgot-password, no social.

## Motion / interaction
- Anchor smooth scroll; scroll progress bar. Reveal fade+rise ~24px staggered; counters count up once. Their reveal lags on fast scroll leaving blank viewports >3s — beat it (trigger earlier / IO rootMargin).
- Hover: card border orange + icon tilt, buttons brighten/lift, nav white, cursor expands; 200-300ms ease.
- Marquee/ticker constant linear, no hover pause.
- Live widgets update in place ~2.5s, no flash; clocks tick 1s.
- Full page loads between pages.

## Reference bugs — do NOT copy, beat them
Tool-count inconsistencies (17/15/16); sector scan never finishes; TPO/Fib/Futures preview missing or wrong; confluence H/L stuck; fib 14 vs 13 TF; counters read 0 before scroll; reveal blank lag; footer year stale; login no recovery; empty grid slot; dead black areas.
