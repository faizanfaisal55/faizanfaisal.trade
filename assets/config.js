/* Faizan Faisal Trades — single place to rebrand.
   Change name/shortName/referralCode/partner here and the whole site updates.
   PARTNER PLACEHOLDERS: partnerName/partnerUrl/referralCode are placeholders
   until the real referral program is finalized. Real UID verification needs
   the partner affiliate API + a backend (phase 3); browser signup stores the
   session locally and does not verify the UID. */
window.FFT_CONFIG = {
  name: "Faizan Faisal Trades",
  shortName: "FFT",
  domain: "faizanfaisal.trade",
  version: "4.4.1",
  tagline: "Order flow, levels and screeners in one browser terminal.",
  referralCode: "FFT",                  // placeholder referral code
  partnerName: "BingX",                 // placeholder partner — set real partner here
  partnerUrl: "#partner",               // placeholder referral link (replace with real affiliate URL)
  partnerIsPlaceholder: true,
  supportEmail: "hello@example.com",    // placeholder
  discordUrl: "#community",             // placeholder; set real Discord invite URL
  defaultSymbol: "BTCUSDT",
  symbols: ["BTCUSDT","ETHUSDT","SOLUSDT","BNBUSDT","XRPUSDT","DOGEUSDT","ADAUSDT","LINKUSDT","AVAXUSDT","NEARUSDT","ARBUSDT","OPUSDT","INJUSDT","SUIUSDT","PEPEUSDT","WIFUSDT","TAOUSDT","RENDERUSDT","FETUSDT","ONDOUSDT"],
  timeframes: ["1m","3m","5m","15m","30m","1h","2h","4h","6h","12h","1d","3d","1w","1M"],
  /* Venues the aggregated depth ladder queries from the browser (Order Flow
     tool shows which ones actually answered; region-blocked venues are
     shown as unavailable, never faked). */
  depthVenues: ["Binance","Bybit","OKX","Bitget","Coinbase","Gate","HTX"],
  /* The three tools that open with no account; the other 14 unlock with a
     free account + partner referral UID. */
  freeToolIds: ["sector-screener","confluence-dashboard","position-size"]
};
