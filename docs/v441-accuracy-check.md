# Accuracy/impression check v4.4.1 vs reference (2027-01-02 20:40-20:46 PKT)

## Exact agreement
- Confluence BTC: both 0/20, all TF 0/4, RSI identical 30.6/29.1/36.6/42.9/31.3, VWAPs within dollars. Flags: anchor definitions differ (AFT monthly=quarterly=yearly Jan 2; FFT differs), FFT integer price/H/L vs AFT 1-decimal, H/L differ $19/$30 beyond rounding.
- Position Size: $10k/1.5%/3% = $5,000.00 both. FFT extras (risk $, qty, margin, liquidation) plus.
- Majors strip ~0.01-0.03pp agreement.

## Sector: maths right, taxonomy differs
Defaults differ (FFT 1H+ecosystems, AFT 1D hide ecosystems), universes 384/1,092 vs 514, AFT sectors larger/overlapping (L1 88 vs 38). Like-for-like mostly within ~0.6pp; RWA biggest gap (6 vs 27 coins), Privacy 4H sign disagree. No TradFi/Fan Tokens on FFT — top sector headline visibly disagrees. Explain or align taxonomy/defaults.

## Hero data issues (demo-critical)
1. Ladder lags headline: mid/last $5-23 above every ladder row repeatedly, spread claimed 0.10. Multiple BTC prices on homepage at once.
2. Silent venue switching: first load Bybit-scale values under binance label; later Binance-scale funding sign flip, OI/volume ~double. Label venue truthfully/stickily.
3. Bid/ask % unstable despite smoothed (39/61->57/43->42/58->70/30 in 2min), caption changed after load. Method differs from AFT top-50.
4. Sector opens stale cache 16m then re-ranks.
5. Discord "link soon", github.io URL vs footer domain, signup/login forms while Unlocked, ticker connecting/dashes first paint.
6. Feature previews: RSI preview bars show 24H change not RSI, truncated price; VP POC unlabeled clash; OF bullets duplicated as steps; caption overlaps ladder row.
7. Confluence skeleton unlabeled; integer formatting.
8. Depth-terrain chart empty spikes odd axis; copy/button contrast over bright terrain; circular badge clipped.
9. Guides filter counts sum 15 for 14; worked check generic; 330 tests claim weaker than AFT specific counts.

Positives: toolkit/guides/auth/free tools clean professional, no broken images/overlap outside above. Mobile unverified in browser.
