# FFT Dedicated Data Accuracy Audit (queued 2027-01-02, after v4.5 polish, before/with Phase 2)

No UI redesign, no feature changes in this audit.
1. Run all existing automated tests, report actual results.
2. Resolve README 330 tests vs accuracy report 195 tests discrepancy.
3. Independently verify RSI, EMA, ATR, VWAP, CVD, Cipher B vs reference calculations.
4. Validate Binance, Bybit, OKX API integrations.
5. Verify spot/perpetual never mixed silently.
6. Test order-book spread, imbalance, cross-exchange aggregation.
7. Audit footprint historical trade completeness.
8. Audit Volume Profile + TPO approximation limitations.
9. Verify stale/demo labels all 17 tools.
10. Identify calculation/data-source bugs and fix them.

Produce new docs/accuracy-report.md: actual test count, passed/failed, independent comparisons, exchange-by-exchange results, known limitations, reproducible test instructions. No 100% accuracy claims, no invented results. Preserve Pages deployment + functionality.
