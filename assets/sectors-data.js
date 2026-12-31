/*
 * Faizan Faisal Trades — sector mapping for the crypto terminal (v2).
 *
 * Hand-maintained and approximate: sector assignment is editorial, not
 * authoritative, and a coin appears in only ONE sector to keep the
 * aggregation clean (e.g. SOL sits in Layer 1, not Solana Ecosystem;
 * BTC sits in Layer 1, not Bitcoin Ecosystem).
 *
 * Each coin: { s: base ticker without the USDT suffix, w: weight }.
 * Weights are rough relative market-cap magnitudes WITHIN a sector
 * (BTC/ETH/BNB-scale names are huge, small caps are tiny). They are
 * only used for cap-weighted sector change, with a per-coin cap
 * applied by the consumer so one giant cannot fully dominate a sector.
 * Refresh weights occasionally; exact values are not critical.
 *
 * Browser: window.FFT_SECTORS. Node: module.exports.
 */
(function () {
  "use strict";

  var FFT_SECTORS = [
    {
      name: "Layer 1",
      coins: [
        { s: "BTC", w: 100 }, { s: "ETH", w: 48 }, { s: "SOL", w: 13 },
        { s: "TON", w: 6 }, { s: "TRX", w: 5.5 }, { s: "ADA", w: 4.5 },
        { s: "AVAX", w: 3.2 }, { s: "SUI", w: 2.8 }, { s: "DOT", w: 2.2 },
        { s: "NEAR", w: 2 }, { s: "APT", w: 1.8 }, { s: "HBAR", w: 1.7 },
        { s: "ICP", w: 1.4 }, { s: "KAS", w: 1.2 }, { s: "VET", w: 1 },
        { s: "ATOM", w: 0.9 }, { s: "ALGO", w: 0.8 }, { s: "SEI", w: 0.6 },
        { s: "FTM", w: 0.55 }, { s: "XTZ", w: 0.45 }, { s: "NEO", w: 0.35 },
        { s: "EGLD", w: 0.3 }
      ]
    },
    {
      name: "Layer 2",
      coins: [
        { s: "POL", w: 2.2 }, { s: "MNT", w: 1.8 }, { s: "ARB", w: 1.6 },
        { s: "OP", w: 1.4 }, { s: "IMX", w: 1.1 }, { s: "TIA", w: 1 },
        { s: "STRK", w: 0.7 }, { s: "ZK", w: 0.6 }, { s: "MOVE", w: 0.4 },
        { s: "LRC", w: 0.35 }, { s: "BLAST", w: 0.3 }, { s: "METIS", w: 0.25 },
        { s: "ALT", w: 0.25 }, { s: "SCR", w: 0.2 }, { s: "SKL", w: 0.18 },
        { s: "MANTA", w: 0.15 }, { s: "XAI", w: 0.15 }, { s: "DYM", w: 0.12 },
        { s: "BOBA", w: 0.12 }, { s: "CELR", w: 0.12 }
      ]
    },
    {
      name: "Meme",
      coins: [
        { s: "DOGE", w: 18 }, { s: "SHIB", w: 7 }, { s: "PEPE", w: 4 },
        { s: "WIF", w: 2 }, { s: "BONK", w: 1.6 }, { s: "FLOKI", w: 1.2 },
        { s: "POPCAT", w: 0.7 }, { s: "BRETT", w: 0.6 }, { s: "FARTCOIN", w: 0.6 },
        { s: "BOME", w: 0.5 }, { s: "SPX", w: 0.5 }, { s: "NOT", w: 0.45 },
        { s: "NEIRO", w: 0.4 }, { s: "PNUT", w: 0.4 }, { s: "MEW", w: 0.35 },
        { s: "MOG", w: 0.35 }, { s: "DOGS", w: 0.35 }, { s: "TURBO", w: 0.3 },
        { s: "GOAT", w: 0.25 }, { s: "ACT", w: 0.2 }, { s: "HMSTR", w: 0.2 },
        { s: "MOODENG", w: 0.15 }
      ]
    },
    {
      name: "AI",
      coins: [
        { s: "TAO", w: 3.5 }, { s: "RENDER", w: 2.2 }, { s: "WLD", w: 2 },
        { s: "FET", w: 1.4 }, { s: "VIRTUAL", w: 1.2 }, { s: "AI16Z", w: 0.6 },
        { s: "OCEAN", w: 0.4 }, { s: "AGIX", w: 0.35 }, { s: "AIXBT", w: 0.3 },
        { s: "AIOZ", w: 0.25 }, { s: "VANA", w: 0.2 }, { s: "NMR", w: 0.15 },
        { s: "ARC", w: 0.15 }, { s: "GRIFFAIN", w: 0.15 }, { s: "ZEREBRO", w: 0.12 },
        { s: "PHB", w: 0.12 }, { s: "SWARMS", w: 0.1 }, { s: "PAAL", w: 0.06 },
        { s: "CTXC", w: 0.08 }, { s: "ALCH", w: 0.05 }
      ]
    },
    {
      name: "Gaming",
      coins: [
        { s: "RON", w: 1 }, { s: "AXS", w: 0.9 }, { s: "SAND", w: 0.9 },
        { s: "MANA", w: 0.9 }, { s: "GALA", w: 0.9 }, { s: "BEAM", w: 0.5 },
        { s: "SUPER", w: 0.35 }, { s: "PRIME", w: 0.35 }, { s: "YGG", w: 0.3 },
        { s: "WEMIX", w: 0.3 }, { s: "PIXEL", w: 0.25 }, { s: "ENJ", w: 0.25 },
        { s: "ILV", w: 0.25 }, { s: "MAGIC", w: 0.2 }, { s: "BIGTIME", w: 0.18 },
        { s: "EDU", w: 0.15 }, { s: "PORTAL", w: 0.15 }, { s: "XPLA", w: 0.12 },
        { s: "ACE", w: 0.12 }, { s: "HOOK", w: 0.08 }, { s: "GHST", w: 0.08 },
        { s: "UOS", w: 0.06 }
      ]
    },
    {
      name: "RWA",
      coins: [
        { s: "ONDO", w: 3 }, { s: "OM", w: 1.2 }, { s: "XAUT", w: 1 },
        { s: "PAXG", w: 0.8 }, { s: "POLYX", w: 0.25 }, { s: "CFG", w: 0.15 },
        { s: "USUAL", w: 0.15 }, { s: "MPL", w: 0.12 }, { s: "TRU", w: 0.08 },
        { s: "CPOOL", w: 0.06 }, { s: "RIO", w: 0.06 }, { s: "PROPC", w: 0.05 },
        { s: "BOSON", w: 0.05 }, { s: "CHEX", w: 0.05 }, { s: "NXRA", w: 0.04 },
        { s: "GFI", w: 0.04 }, { s: "TOKEN", w: 0.03 }, { s: "HIFI", w: 0.03 }
      ]
    },
    {
      name: "Exchange Tokens",
      coins: [
        { s: "BNB", w: 95 }, { s: "LEO", w: 6 }, { s: "OKB", w: 3.5 },
        { s: "CRO", w: 3 }, { s: "BGB", w: 2.5 }, { s: "GT", w: 1.8 },
        { s: "KCS", w: 1.2 }, { s: "HTX", w: 0.8 }, { s: "MX", w: 0.6 },
        { s: "NEXO", w: 0.6 }, { s: "FTT", w: 0.25 }, { s: "CET", w: 0.25 },
        { s: "WOO", w: 0.2 }, { s: "LAT", w: 0.05 }, { s: "BSW", w: 0.03 },
        { s: "KINE", w: 0.02 }
      ]
    },
    {
      name: "Payments & Stablecoin Infra",
      coins: [
        { s: "XRP", w: 28 }, { s: "LTC", w: 7 }, { s: "XLM", w: 3.5 },
        { s: "XDC", w: 0.7 }, { s: "CELO", w: 0.35 }, { s: "DASH", w: 0.35 },
        { s: "FXS", w: 0.25 }, { s: "COTI", w: 0.25 }, { s: "LUNC", w: 0.25 },
        { s: "AMP", w: 0.15 }, { s: "ACH", w: 0.12 }, { s: "TEL", w: 0.12 },
        { s: "NANO", w: 0.08 }, { s: "SXP", w: 0.08 }, { s: "PUNDIX", w: 0.08 },
        { s: "USTC", w: 0.08 }, { s: "OMG", w: 0.06 }, { s: "REQ", w: 0.05 },
        { s: "DGB", w: 0.04 }, { s: "STPT", w: 0.03 }
      ]
    },
    {
      name: "Privacy",
      coins: [
        { s: "XMR", w: 6 }, { s: "ZEC", w: 1.2 }, { s: "DCR", w: 0.35 },
        { s: "ROSE", w: 0.35 }, { s: "MINA", w: 0.25 }, { s: "SCRT", w: 0.12 },
        { s: "AZERO", w: 0.12 }, { s: "ZEN", w: 0.12 }, { s: "NYM", w: 0.08 },
        { s: "DUSK", w: 0.08 }, { s: "RAIL", w: 0.06 }, { s: "TORN", w: 0.05 },
        { s: "KMD", w: 0.04 }, { s: "ARRR", w: 0.03 }, { s: "FIRO", w: 0.03 },
        { s: "XHV", w: 0.02 }, { s: "PRV", w: 0.02 }
      ]
    },
    {
      name: "Oracle",
      coins: [
        { s: "LINK", w: 14 }, { s: "FLR", w: 1.2 }, { s: "PYTH", w: 0.9 },
        { s: "BAND", w: 0.18 }, { s: "UMA", w: 0.15 }, { s: "API3", w: 0.12 },
        { s: "TRB", w: 0.12 }, { s: "SUPRA", w: 0.1 }, { s: "RED", w: 0.08 },
        { s: "WIN", w: 0.06 }, { s: "DIA", w: 0.06 }, { s: "ORAI", w: 0.05 },
        { s: "REP", w: 0.04 }, { s: "NEST", w: 0.04 }, { s: "GLQ", w: 0.03 },
        { s: "MOC", w: 0.03 }, { s: "DOS", w: 0.02 }
      ]
    },
    {
      name: "Storage",
      coins: [
        { s: "FIL", w: 2.5 }, { s: "AR", w: 1 }, { s: "BTT", w: 0.5 },
        { s: "XCH", w: 0.35 }, { s: "HOT", w: 0.25 }, { s: "STORJ", w: 0.25 },
        { s: "SC", w: 0.15 }, { s: "BZZ", w: 0.06 }, { s: "CESS", w: 0.04 },
        { s: "KYVE", w: 0.04 }, { s: "CRU", w: 0.03 }, { s: "LAMB", w: 0.03 },
        { s: "SIGNA", w: 0.02 }, { s: "ARDR", w: 0.02 }, { s: "BLZ", w: 0.02 },
        { s: "DMC", w: 0.02 }
      ]
    },
    {
      name: "Compute & DePIN",
      coins: [
        { s: "THETA", w: 1.2 }, { s: "HNT", w: 1.2 }, { s: "AKT", w: 0.55 },
        { s: "GRASS", w: 0.5 }, { s: "IO", w: 0.4 }, { s: "ATH", w: 0.35 },
        { s: "ANKR", w: 0.35 }, { s: "GLM", w: 0.35 }, { s: "JASMY", w: 0.35 },
        { s: "FLUX", w: 0.25 }, { s: "IOTX", w: 0.2 }, { s: "RLC", w: 0.2 },
        { s: "NOS", w: 0.15 }, { s: "POWR", w: 0.15 }, { s: "PEAQ", w: 0.12 },
        { s: "HONEY", w: 0.12 }, { s: "DIMO", w: 0.1 }, { s: "XYO", w: 0.1 },
        { s: "DENT", w: 0.1 }, { s: "GEOD", w: 0.08 }, { s: "MOBILE", w: 0.08 },
        { s: "WXM", w: 0.05 }, { s: "IOT", w: 0.05 }
      ]
    },
    {
      name: "NFT & Metaverse",
      coins: [
        { s: "APE", w: 0.9 }, { s: "CHZ", w: 0.8 }, { s: "FLOW", w: 0.7 },
        { s: "BLUR", w: 0.35 }, { s: "MEME", w: 0.25 }, { s: "WAXP", w: 0.12 },
        { s: "PYR", w: 0.12 }, { s: "ALICE", w: 0.12 }, { s: "LOOKS", w: 0.08 },
        { s: "DAR", w: 0.08 }, { s: "HIGH", w: 0.08 }, { s: "TVK", w: 0.06 },
        { s: "CUBE", w: 0.05 }, { s: "RARI", w: 0.04 }, { s: "OMI", w: 0.03 },
        { s: "NFTX", w: 0.03 }, { s: "X2Y2", w: 0.02 }, { s: "DEGO", w: 0.02 }
      ]
    },
    {
      name: "Liquid Staking & Restaking",
      coins: [
        { s: "LDO", w: 2.2 }, { s: "ETHFI", w: 1.2 }, { s: "EIGEN", w: 1 },
        { s: "RPL", w: 0.5 }, { s: "SSV", w: 0.35 }, { s: "REZ", w: 0.25 },
        { s: "SWELL", w: 0.12 }, { s: "OMNI", w: 0.12 }, { s: "LAYER", w: 0.1 },
        { s: "PUFFER", w: 0.08 }, { s: "KERNEL", w: 0.06 }, { s: "SD", w: 0.05 },
        { s: "FIS", w: 0.05 }, { s: "BR", w: 0.05 }, { s: "PSTAKE", w: 0.04 },
        { s: "SWISE", w: 0.03 }, { s: "LBR", w: 0.02 }
      ]
    },
    {
      name: "Derivatives",
      coins: [
        { s: "HYPE", w: 12 }, { s: "INJ", w: 1.8 }, { s: "DYDX", w: 0.7 },
        { s: "GMX", w: 0.6 }, { s: "SNX", w: 0.45 }, { s: "AEVO", w: 0.12 },
        { s: "ORDER", w: 0.08 }, { s: "GNS", w: 0.08 }, { s: "PERP", w: 0.06 },
        { s: "RBN", w: 0.05 }, { s: "DPX", w: 0.04 }, { s: "LYRA", w: 0.03 },
        { s: "PREMIA", w: 0.03 }, { s: "MUX", w: 0.03 }, { s: "LVL", w: 0.03 },
        { s: "HEGIC", w: 0.02 }
      ]
    },
    {
      name: "DEX",
      coins: [
        { s: "UNI", w: 6.5 }, { s: "RUNE", w: 2.2 }, { s: "CAKE", w: 1.8 },
        { s: "AERO", w: 1.2 }, { s: "CRV", w: 0.9 }, { s: "1INCH", w: 0.4 },
        { s: "OSMO", w: 0.35 }, { s: "ZRX", w: 0.35 }, { s: "COW", w: 0.35 },
        { s: "SUSHI", w: 0.25 }, { s: "KAVA", w: 0.25 }, { s: "FLIP", w: 0.25 },
        { s: "BAL", w: 0.15 }, { s: "JOE", w: 0.15 }, { s: "INST", w: 0.15 },
        { s: "VELO", w: 0.12 }, { s: "DODO", w: 0.08 }, { s: "HFT", w: 0.06 },
        { s: "ASTRO", w: 0.05 }, { s: "RAM", w: 0.04 }
      ]
    },
    {
      name: "Lending",
      coins: [
        { s: "AAVE", w: 3.2 }, { s: "SKY", w: 1.8 }, { s: "MORPHO", w: 1 },
        { s: "COMP", w: 0.6 }, { s: "SPK", w: 0.35 }, { s: "XVS", w: 0.25 },
        { s: "JST", w: 0.18 }, { s: "LQTY", w: 0.12 }, { s: "SILO", w: 0.12 },
        { s: "RDNT", w: 0.08 }, { s: "GEAR", w: 0.08 }, { s: "WELL", w: 0.08 },
        { s: "BNT", w: 0.08 }, { s: "QI", w: 0.06 }, { s: "EUL", w: 0.06 },
        { s: "ALPACA", w: 0.04 }, { s: "CREAM", w: 0.02 }, { s: "DF", w: 0.02 }
      ]
    },
    {
      name: "Yield & Vaults",
      coins: [
        { s: "ENA", w: 3.5 }, { s: "PENDLE", w: 2.2 }, { s: "YFI", w: 0.35 },
        { s: "CVX", w: 0.35 }, { s: "BIFI", w: 0.15 }, { s: "BADGER", w: 0.08 },
        { s: "ALCX", w: 0.06 }, { s: "FARM", w: 0.05 }, { s: "KP3R", w: 0.04 },
        { s: "SOMM", w: 0.03 }, { s: "RGT", w: 0.03 }, { s: "AUTO", w: 0.02 },
        { s: "VSP", w: 0.02 }, { s: "IDLE", w: 0.02 }, { s: "APY", w: 0.02 },
        { s: "ICE", w: 0.02 }
      ]
    },
    {
      name: "Bridge & Interop",
      coins: [
        { s: "QNT", w: 2 }, { s: "W", w: 1.8 }, { s: "ZRO", w: 1.2 },
        { s: "AXL", w: 0.45 }, { s: "STG", w: 0.35 }, { s: "ACX", w: 0.25 },
        { s: "DBR", w: 0.15 }, { s: "ICX", w: 0.12 }, { s: "SYN", w: 0.08 },
        { s: "CACAO", w: 0.08 }, { s: "HOP", w: 0.05 }, { s: "REN", w: 0.05 },
        { s: "NEXT", w: 0.04 }, { s: "NOM", w: 0.03 }, { s: "MULTI", w: 0.02 },
        { s: "INTR", w: 0.02 }, { s: "AION", w: 0.02 }
      ]
    },
    {
      name: "Wallet & Infra",
      coins: [
        { s: "TWT", w: 1.2 }, { s: "ENS", w: 1.2 }, { s: "SAFE", w: 0.6 },
        { s: "GAL", w: 0.35 }, { s: "MASK", w: 0.35 }, { s: "CKB", w: 0.35 },
        { s: "ONE", w: 0.35 }, { s: "WAVES", w: 0.35 }, { s: "SFP", w: 0.25 },
        { s: "C98", w: 0.25 }, { s: "ID", w: 0.25 }, { s: "ZIL", w: 0.25 },
        { s: "LSK", w: 0.15 }, { s: "CTSI", w: 0.12 }, { s: "IOST", w: 0.12 },
        { s: "TPT", w: 0.08 }, { s: "KDA", w: 0.08 }, { s: "ARK", w: 0.08 },
        { s: "NKN", w: 0.06 }, { s: "FRONT", w: 0.04 }, { s: "MATH", w: 0.03 }
      ]
    },
    {
      name: "Data & Indexing",
      coins: [
        { s: "GRT", w: 1.6 }, { s: "IOTA", w: 0.9 }, { s: "TRAC", w: 0.35 },
        { s: "ONT", w: 0.25 }, { s: "NU", w: 0.15 }, { s: "SQD", w: 0.12 },
        { s: "CARV", w: 0.12 }, { s: "RSS3", w: 0.08 }, { s: "CQT", w: 0.08 },
        { s: "LIT", w: 0.08 }, { s: "INDEX", w: 0.08 }, { s: "CVC", w: 0.05 },
        { s: "DATA", w: 0.05 }, { s: "SUB", w: 0.04 }, { s: "MASA", w: 0.04 },
        { s: "SOUL", w: 0.03 }, { s: "FOAM", w: 0.02 }, { s: "ROOK", w: 0.02 }
      ]
    },
    {
      name: "Social",
      coins: [
        { s: "KAITO", w: 0.25 }, { s: "HIVE", w: 0.18 }, { s: "CYBER", w: 0.15 },
        { s: "ZORA", w: 0.15 }, { s: "STEEM", w: 0.12 }, { s: "AUDIO", w: 0.12 },
        { s: "DEGEN", w: 0.12 }, { s: "DESO", w: 0.08 }, { s: "COOKIE", w: 0.08 },
        { s: "VINE", w: 0.05 }, { s: "RLY", w: 0.04 }, { s: "LBC", w: 0.03 },
        { s: "WHALE", w: 0.03 }, { s: "LOUD", w: 0.03 }, { s: "HIGHER", w: 0.03 },
        { s: "BLURT", w: 0.02 }, { s: "BBS", w: 0.02 }, { s: "XCAD", w: 0.02 }
      ]
    },
    {
      name: "Move-to-Earn & Health",
      coins: [
        { s: "GMT", w: 0.35 }, { s: "SWEAT", w: 0.08 }, { s: "GST", w: 0.05 },
        { s: "RSC", w: 0.04 }, { s: "FITFI", w: 0.03 }, { s: "MED", w: 0.03 },
        { s: "SOLVE", w: 0.03 }, { s: "LYM", w: 0.03 }, { s: "GENE", w: 0.02 },
        { s: "WLKN", w: 0.02 }, { s: "AME", w: 0.02 }, { s: "DEFIT", w: 0.02 },
        { s: "VITA", w: 0.02 }, { s: "CALO", w: 0.02 }, { s: "MOOV", w: 0.02 }
      ]
    },
    {
      name: "Bitcoin Ecosystem",
      coins: [
        { s: "BCH", w: 12 }, { s: "STX", w: 2.2 }, { s: "CORE", w: 2 },
        { s: "BSV", w: 0.8 }, { s: "ORDI", w: 0.7 }, { s: "SATS", w: 0.5 },
        { s: "DOG", w: 0.35 }, { s: "MERL", w: 0.25 }, { s: "FB", w: 0.15 },
        { s: "MUBI", w: 0.08 }, { s: "B2", w: 0.08 }, { s: "ALEX", w: 0.06 },
        { s: "KEEP", w: 0.06 }, { s: "PUPS", w: 0.06 }, { s: "BITCOIN", w: 0.05 },
        { s: "CATS", w: 0.05 }, { s: "RATS", w: 0.04 }, { s: "WELSH", w: 0.04 },
        { s: "NAT", w: 0.03 }, { s: "VELAR", w: 0.03 }
      ]
    },
    {
      name: "Solana Ecosystem",
      coins: [
        { s: "JUP", w: 2 }, { s: "JTO", w: 1.2 }, { s: "RAY", w: 1 },
        { s: "DRIFT", w: 0.35 }, { s: "ORCA", w: 0.35 }, { s: "KMNO", w: 0.25 },
        { s: "TNSR", w: 0.15 }, { s: "GIGA", w: 0.15 }, { s: "MNDE", w: 0.12 },
        { s: "ZEUS", w: 0.12 }, { s: "PONKE", w: 0.12 }, { s: "RETARDIO", w: 0.12 },
        { s: "ATLAS", w: 0.08 }, { s: "FIDA", w: 0.08 }, { s: "SAMO", w: 0.08 },
        { s: "WEN", w: 0.08 }, { s: "FWOG", w: 0.08 }, { s: "MOTHER", w: 0.08 },
        { s: "MNGO", w: 0.06 }, { s: "POLIS", w: 0.05 }, { s: "SIGMA", w: 0.05 },
        { s: "STEP", w: 0.05 }, { s: "SLND", w: 0.04 }, { s: "MANEKI", w: 0.04 }
      ]
    }
  ];

  if (typeof window !== "undefined") {
    window.FFT_SECTORS = FFT_SECTORS;
  }
  if (typeof globalThis !== "undefined") {
    globalThis.FFT_SECTORS = FFT_SECTORS;
  }
  if (typeof module !== "undefined" && module.exports) {
    module.exports = FFT_SECTORS;
  }
})();
