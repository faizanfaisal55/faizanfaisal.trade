# v4.2 vs reference side-by-side (live browser 2027-01-02 18:49-18:56 PKT, 1920x743)

## Still worse/different, ranked
1. Hero terrain too low/dark: ours first viewport ~80% black, terrain below fold, dim/fogged, brown clump bottom-right, empty black upper-right. Scrolling reveals vivid blue terrain — camera Y-offset/fog/exposure problem. Fix: raise camera target/lower terrain origin so ridge crosses behind headline, cut fog, lift saturation/brightness. Motion comparable.
2. Hero type ~1.4x reference, body ~28px/6 lines vs ~19px/3, left margin ~35px vs ~85px. CTAs/stats below fold on ours, in first viewport on theirs. Fix clamp headline, body 18-20px narrower measure, padding ~84px. Same oversizing in section headings (ours left white; theirs centred orange outline-word), tool cards, tool headers.
3. Stats hard black rectangle ~60% width, terrain abruptly exposed right; theirs transparent fade. Circular badge decorative vs their Enter-terminal CTA. Nav Unlocked+Get started, no Log in entry for first visitor (theirs Discord+Log in+Get started).
4. Placeholder/demo copy visible: partner placeholders note, Demo unlock button, UID verification not active. Most trust-damaging. Remove/hide.
5. Feature previews fake/stale: mock ladder ~97,000 vs live ~46,850, same generic ladder for footprint/sector, generic wave signals. Feed live data, per-tool preview type. Our 2-col layout better, needs real numbers.
6. Free-tool pages waste viewport on marketing header; calculator live strip unnecessary + stale example. Compact one-line headers. Confluence duplicate Symbol/Market controls; Sector duplicate refresh/status, contradictory 60s vs 5min, 376/1,092 coins vs 1,000+ claim.
7. Widget: depth chart one purple spike rest flat (cap/log), ladder sizes 0.00 (theirs 3 decimals), ask colors mixed, chips clipped by nav, back-to-top overlaps ladder, ticker no $/icons, marquee clipped top, first-paint price inconsistency across widgets. Both tick ~2.5s; our ticker fresher.
8. Cards taller (badge above icon vs same row), all-orange icons vs varied, only Explore clickable vs whole-card. Partner no BingX logo/Open account button. Community text-only vs photo/live Discord counts/join. Guides pill full-width broken; article no date/TOC, short, duplicated intro vs dated TOC/tables/author. Footer columns bunched right, empty centre, duplicated disclaimer vs even 5-col.
9. Auth: signup single card vs split benefits+steps/form; login email+UID no password/forgot vs email+password.
10. Hash routes + generic title vs real paths/per-page titles; unknown hash silently homepage. (GitHub Pages: use history routing with 404.html fallback or per-route static shells; at minimum per-route document.title + unknown-route handling.)

## Ours already better
Free tools load (reference sector rate-limited, confluence failed); richer output (heatmap/breadth/toggles, 20-check confluence, live previews); hero stats immediate vs counters 0; widget density; honesty copy.

## Reference flaws to beat
Counters 0, tool-count inconsistency, free-tool failures no cache fallback (add stale-cache), giant custom cursor (shrink/drop ours), dead vertical space, login no forgot/show password, ticker stale, feature widget connecting.

## Priority
Terrain position/exposure -> type scale+padding -> remove placeholder copy -> live feature previews -> compact tool headers -> 3-decimal sizes + depth scaling -> whole-card links + guide pill -> routes/titles.
Mobile untested in this pass — check separately.
