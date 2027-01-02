/*
 * Faizan Faisal Trades — sector mapping for the crypto terminal (v4).
 *
 * 1092 coins across 26 sectors. Generated 2027-01-01 by merging the
 * previous hand-maintained map (editorial assignment wins) with
 * CoinGecko public category membership (top 250 per category by
 * market cap; categories: layer-1, layer-2, meme-token,
 * artificial-intelligence, gaming, real-world-assets-rwa,
 * centralized-exchange-token-cex, payment-solutions, privacy-coins,
 * oracle, storage, depin, non-fungible-tokens-nft + metaverse,
 * liquid-staking-tokens, decentralized-derivatives,
 * decentralized-exchange, lending-borrowing, yield-aggregator,
 * cross-chain-communication, wallets, data-availability, socialfi,
 * move-to-earn + healthcare, bitcoin-ecosystem, solana-ecosystem).
 * v4.5 taxonomy split: tokenized equities/ETFs (xStocks *X, Backed
 * *B, Ondo Global Markets *ON tickers already in the map) moved out
 * of RWA / Solana Ecosystem into "TradFi" (17 coins). Gold, T-bills
 * and other real-world assets stay in RWA. No Fan Token sector: only
 * one genuine fan token (CHZ) is mapped, too few for an honest sector.
 * Functional sectors claim coins before generic Layer 1 / ecosystem
 * sectors; each coin sits in exactly ONE sector. Stablecoins,
 * wrapped duplicates and leveraged tokens are excluded; new
 * additions need >= $3M market cap at generation time.
 *
 * Each coin: { s: base ticker without USDT suffix, w: weight }.
 * w = market cap in $B at generation time (min 0.01), refreshed
 * from CoinGecko where known; only used for cap-weighted sector
 * change with a per-coin cap applied by the consumer. Live caps
 * (FFT_API.marketCaps) should override w when available.
 * Sector assignment is editorial, not authoritative; listings and
 * caps drift — regenerate periodically.
 *
 * Browser: window.FFT_SECTORS. Node: module.exports.
 */
(function () {
  "use strict";

  var FFT_SECTORS = [
    {
      name: "Layer 1",
      coins: [
        { s: "BTC", w: 987.02 }, { s: "ETH", w: 197.639 }, { s: "SOL", w: 36.2323 }, { s: "TRX", w: 27.2736 }, 
        { s: "TON", w: 6 }, { s: "ADA", w: 4.8275 }, { s: "CC", w: 4.0478 }, { s: "NEAR", w: 3.5511 }, 
        { s: "AVAX", w: 2.5282 }, { s: "SUI", w: 2.3305 }, { s: "DOT", w: 2.2 }, { s: "HBAR", w: 1.9452 }, 
        { s: "GRAM", w: 1.9091 }, { s: "ALGO", w: 1.0236 }, { s: "ATOM", w: 0.9 }, { s: "ICP", w: 0.7947 }, 
        { s: "ETC", w: 0.7576 }, { s: "NIGHT", w: 0.7036 }, { s: "PI", w: 0.7033 }, { s: "KAS", w: 0.5991 }, 
        { s: "FTM", w: 0.55 }, { s: "NEO", w: 0.35 }, { s: "VET", w: 0.3313 }, { s: "APT", w: 0.2922 }, 
        { s: "MON", w: 0.2429 }, { s: "XTZ", w: 0.2136 }, { s: "OZO", w: 0.2073 }, { s: "SEI", w: 0.2022 }, 
        { s: "KAIA", w: 0.1623 }, { s: "XPL", w: 0.1291 }, { s: "S", w: 0.107 }, { s: "XCN", w: 0.1016 }, 
        { s: "XEC", w: 0.0932 }, { s: "A", w: 0.0919 }, { s: "EGLD", w: 0.0772 }, { s: "PLUME", w: 0.0616 }, 
        { s: "RITUAL", w: 0.0517 }, { s: "AP3X", w: 0.049 }, { s: "CTC", w: 0.0447 }, { s: "INIT", w: 0.0444 }, 
        { s: "ARIAX", w: 0.0433 }, { s: "VTHO", w: 0.041 }, { s: "ABEY", w: 0.0353 }, { s: "QANX", w: 0.0332 }, 
        { s: "ALEO", w: 0.032 }, { s: "SPLD", w: 0.0313 }, { s: "UBTC", w: 0.0287 }, { s: "ELF", w: 0.0287 }, 
        { s: "SOMI", w: 0.0286 }, { s: "ASSET", w: 0.0284 }, { s: "GEODE", w: 0.0278 }, { s: "BERA", w: 0.0265 }, 
        { s: "ONG", w: 0.0255 }, { s: "IRYS", w: 0.0244 }, { s: "CSPR", w: 0.0226 }, { s: "MMUI", w: 0.02 }, 
        { s: "APTM", w: 0.0186 }, { s: "G", w: 0.0184 }, { s: "NES", w: 0.0177 }, { s: "MGO", w: 0.0165 }, 
        { s: "BTY", w: 0.0157 }, { s: "VRSC", w: 0.0152 }, { s: "ETN", w: 0.014 }, { s: "XP", w: 0.0126 }, 
        { s: "ERG", w: 0.0123 }, { s: "ZTC", w: 0.0112 }, { s: "PAW", w: 0.0112 }, { s: "TSC", w: 0.0112 }, 
        { s: "GNOT", w: 0.0109 }, { s: "UCN", w: 0.01 }, { s: "XION", w: 0.01 }, { s: "VERONA", w: 0.01 }
      ]
    },
    {
      name: "Layer 2",
      coins: [
        { s: "ARB", w: 0.6824 }, { s: "STRK", w: 0.6382 }, { s: "MNT", w: 0.593 }, { s: "POL", w: 0.5865 }, 
        { s: "MOVE", w: 0.4 }, { s: "LRC", w: 0.35 }, { s: "BLAST", w: 0.3 }, { s: "ADI", w: 0.2993 }, 
        { s: "TIA", w: 0.2563 }, { s: "SCR", w: 0.2 }, { s: "OP", w: 0.1468 }, { s: "DYM", w: 0.12 }, 
        { s: "ZK", w: 0.0781 }, { s: "PROM", w: 0.0728 }, { s: "IMX", w: 0.0633 }, { s: "LINEA", w: 0.0449 }, 
        { s: "MEGA", w: 0.0409 }, { s: "AZTEC", w: 0.0369 }, { s: "HEZ", w: 0.0327 }, { s: "XDAI", w: 0.0319 }, 
        { s: "ASTR", w: 0.0314 }, { s: "ALT", w: 0.0311 }, { s: "KII", w: 0.0307 }, { s: "CTR", w: 0.0274 }, 
        { s: "MTL", w: 0.0167 }, { s: "METIS", w: 0.0144 }, { s: "SKL", w: 0.0143 }, { s: "MANTA", w: 0.0138 }, 
        { s: "TAIKO", w: 0.0129 }, { s: "CELR", w: 0.0118 }, { s: "XAI", w: 0.01 }, { s: "BOBA", w: 0.01 }, 
        { s: "BONE", w: 0.01 }, { s: "KAT", w: 0.01 }, { s: "LUMIA", w: 0.01 }, { s: "BLEND", w: 0.01 }, 
        { s: "FHE", w: 0.01 }, { s: "BOB", w: 0.01 }, { s: "FUEL", w: 0.01 }, { s: "SOPH", w: 0.01 }
      ]
    },
    {
      name: "Meme",
      coins: [
        { s: "DOGE", w: 7.2481 }, { s: "SHIB", w: 1.7764 }, { s: "PEPE", w: 1.5423 }, { s: "M", w: 0.844 }, 
        { s: "POPCAT", w: 0.7 }, { s: "BRETT", w: 0.6 }, { s: "NEIRO", w: 0.4 }, { s: "PNUT", w: 0.4 }, 
        { s: "DOGS", w: 0.35 }, { s: "APEPE", w: 0.2934 }, { s: "TRUMP", w: 0.2723 }, { s: "SPX", w: 0.2602 }, 
        { s: "GOAT", w: 0.25 }, { s: "PENGU", w: 0.2164 }, { s: "ACT", w: 0.2 }, { s: "HMSTR", w: 0.2 }, 
        { s: "BONK", w: 0.1683 }, { s: "FLOKI", w: 0.1402 }, { s: "BAN", w: 0.1319 }, { s: "WIF", w: 0.1192 }, 
        { s: "COCO", w: 0.1083 }, { s: "USELESS", w: 0.1077 }, { s: "YZY", w: 0.0879 }, { s: "FARTCOIN", w: 0.072 }, 
        { s: "BANANAS31", w: 0.0592 }, { s: "CHEEMS", w: 0.0555 }, { s: "CASHCAT", w: 0.0503 }, { s: "PURR", w: 0.0476 }, 
        { s: "MELANIA", w: 0.0437 }, { s: "WKC", w: 0.0414 }, { s: "TURBO", w: 0.0403 }, { s: "MARSCOIN", w: 0.0397 }, 
        { s: "HODL", w: 0.0343 }, { s: "LOBO", w: 0.0315 }, { s: "NEET", w: 0.0314 }, { s: "BOME", w: 0.031 }, 
        { s: "TOSHI", w: 0.0291 }, { s: "GOHOME", w: 0.029 }, { s: "TROLL", w: 0.0288 }, { s: "NOT", w: 0.0286 }, 
        { s: "GEKKO", w: 0.0284 }, { s: "MHORSE", w: 0.0281 }, { s: "ZCAT", w: 0.0281 }, { s: "CRABAI", w: 0.027 }, 
        { s: "MUBARAK", w: 0.0268 }, { s: "NYC", w: 0.0264 }, { s: "PORKU", w: 0.0258 }, { s: "MOODENG", w: 0.0245 }, 
        { s: "MEW", w: 0.0243 }, { s: "SNEK", w: 0.0228 }, { s: "HUNDRED", w: 0.022 }, { s: "UTYA", w: 0.0218 }, 
        { s: "PEOPLE", w: 0.0218 }, { s: "REKT", w: 0.0208 }, { s: "MOG", w: 0.0194 }, { s: "MPC", w: 0.0181 }, 
        { s: "GIGGLE", w: 0.018 }, { s: "JOHN", w: 0.0172 }, { s: "ARARA", w: 0.0162 }, { s: "MOOLAH", w: 0.016 }, 
        { s: "TDCCP", w: 0.0153 }, { s: "CA", w: 0.015 }, { s: "FRTC", w: 0.0148 }, { s: "QKA", w: 0.0135 }, 
        { s: "NEFE", w: 0.0133 }, { s: "FUZZY", w: 0.0132 }, { s: "AIX", w: 0.0125 }, { s: "BROCCOLI", w: 0.0123 }, 
        { s: "THEROS", w: 0.0112 }, { s: "LUCIC", w: 0.0111 }, { s: "PCOCK", w: 0.0108 }, { s: "OSAK", w: 0.0106 }
      ]
    },
    {
      name: "AI",
      coins: [
        { s: "WLD", w: 2 }, { s: "VVV", w: 1.9319 }, { s: "TAO", w: 1.795 }, { s: "PIEVERSE", w: 1.2225 }, 
        { s: "AI16Z", w: 0.6 }, { s: "PEARL", w: 0.5778 }, { s: "RENDER", w: 0.5562 }, { s: "AGIX", w: 0.35 }, 
        { s: "AIXBT", w: 0.3 }, { s: "KITE", w: 0.1988 }, { s: "VIRTUAL", w: 0.1882 }, { s: "SENT", w: 0.1811 }, 
        { s: "FET", w: 0.1684 }, { s: "NMR", w: 0.15 }, { s: "UB", w: 0.1456 }, { s: "Q", w: 0.1221 }, 
        { s: "DIEM", w: 0.1019 }, { s: "SN51", w: 0.0941 }, { s: "CTXC", w: 0.08 }, { s: "TAG", w: 0.079 }, 
        { s: "AIOZ", w: 0.0717 }, { s: "VR", w: 0.0703 }, { s: "SN64", w: 0.06 }, { s: "ACU", w: 0.0571 }, 
        { s: "ALLO", w: 0.0448 }, { s: "SN4", w: 0.0433 }, { s: "TFUEL", w: 0.0427 }, { s: "ZETA", w: 0.0415 }, 
        { s: "LPT", w: 0.04 }, { s: "FXNW", w: 0.0389 }, { s: "VANTA", w: 0.0366 }, { s: "OPG", w: 0.0359 }, 
        { s: "GEN", w: 0.0357 }, { s: "QUBIC", w: 0.0349 }, { s: "ZIG", w: 0.0346 }, { s: "0G", w: 0.0333 }, 
        { s: "SURPLUS", w: 0.0321 }, { s: "AIOT", w: 0.0304 }, { s: "SN53", w: 0.0297 }, { s: "OCEAN", w: 0.0295 }, 
        { s: "AI", w: 0.0292 }, { s: "HOLO", w: 0.0288 }, { s: "ARC", w: 0.0284 }, { s: "ELSA", w: 0.0282 }, 
        { s: "COAI", w: 0.028 }, { s: "SN44", w: 0.0276 }, { s: "VELVET", w: 0.0276 }, { s: "SOGNI", w: 0.0275 }, 
        { s: "OPEN", w: 0.0256 }, { s: "ORBIO", w: 0.0247 }, { s: "SN120", w: 0.0245 }, { s: "ZEREBRO", w: 0.0217 }, 
        { s: "ALCH", w: 0.0217 }, { s: "SN3", w: 0.0202 }, { s: "KGEN", w: 0.0196 }, { s: "NIL", w: 0.0194 }, 
        { s: "SN9", w: 0.0193 }, { s: "SAHARA", w: 0.0192 }, { s: "ANTS", w: 0.0189 }, { s: "BNKR", w: 0.0189 }, 
        { s: "POD", w: 0.0185 }, { s: "CCD", w: 0.0181 }, { s: "VANA", w: 0.0178 }, { s: "DNA", w: 0.0176 }, 
        { s: "ABT", w: 0.0175 }, { s: "AO", w: 0.0175 }, { s: "KLED", w: 0.0156 }, { s: "TIG", w: 0.0151 }, 
        { s: "GRIFFAIN", w: 0.01 }, { s: "PHB", w: 0.01 }, { s: "SWARMS", w: 0.01 }, { s: "PAAL", w: 0.01 }
      ]
    },
    {
      name: "Gaming",
      coins: [
        { s: "RON", w: 1 }, { s: "GALA", w: 0.9 }, { s: "PRIME", w: 0.2978 }, { s: "PIXEL", w: 0.25 }, 
        { s: "BEAM", w: 0.1886 }, { s: "EDU", w: 0.15 }, { s: "GOMINING", w: 0.1481 }, { s: "XPLA", w: 0.12 }, 
        { s: "RLB", w: 0.1189 }, { s: "AXS", w: 0.095 }, { s: "MANA", w: 0.0862 }, { s: "SAND", w: 0.0812 }, 
        { s: "SUPER", w: 0.0678 }, { s: "WEMIX", w: 0.0659 }, { s: "UOS", w: 0.06 }, { s: "FORM", w: 0.0445 }, 
        { s: "PC", w: 0.0423 }, { s: "BABYDOGE", w: 0.0405 }, { s: "ENJ", w: 0.0376 }, { s: "UNP", w: 0.0279 }, 
        { s: "DEP", w: 0.0275 }, { s: "MAGIC", w: 0.027 }, { s: "TAKE", w: 0.0252 }, { s: "CATI", w: 0.0248 }, 
        { s: "NXPC", w: 0.0233 }, { s: "ARIA", w: 0.0229 }, { s: "MOCA", w: 0.0222 }, { s: "LION", w: 0.0211 }, 
        { s: "BORA", w: 0.0202 }, { s: "POWER", w: 0.0199 }, { s: "BEAT", w: 0.0194 }, { s: "PYBOBO", w: 0.0188 }, 
        { s: "ZYLO", w: 0.0178 }, { s: "MPLX", w: 0.0177 }, { s: "YGG", w: 0.0169 }, { s: "ILV", w: 0.016 }, 
        { s: "GAME", w: 0.0149 }, { s: "BIGTIME", w: 0.0132 }, { s: "PORTAL", w: 0.0131 }, { s: "HUNT", w: 0.0131 }, 
        { s: "SLP", w: 0.0131 }, { s: "LQR", w: 0.0127 }, { s: "NUMI", w: 0.0103 }, { s: "VERSE", w: 0.0102 }, 
        { s: "ACE", w: 0.01 }, { s: "HOOK", w: 0.01 }, { s: "GHST", w: 0.01 }, { s: "PEPECOIN", w: 0.01 }, 
        { s: "DEOD", w: 0.01 }, { s: "COT", w: 0.01 }, { s: "WOD", w: 0.01 }, { s: "SPCM", w: 0.01 }, 
        { s: "GRND", w: 0.01 }, { s: "FP", w: 0.01 }, { s: "GODS", w: 0.01 }, { s: "SONIC", w: 0.01 }, 
        { s: "SPARKLET", w: 0.01 }, { s: "RYFT", w: 0.01 }, { s: "TLM", w: 0.01 }, { s: "GUN", w: 0.01 }, 
        { s: "MBX", w: 0.01 }, { s: "MAVIA", w: 0.01 }, { s: "CONX", w: 0.01 }, { s: "GFAL", w: 0.01 }, 
        { s: "PLAYR", w: 0.01 }, { s: "SPS", w: 0.01 }, { s: "NAKA", w: 0.01 }, { s: "WILD", w: 0.01 }, 
        { s: "HERO", w: 0.01 }, { s: "PLAY", w: 0.01 }, { s: "RACA", w: 0.01 }
      ]
    },
    {
      name: "RWA",
      coins: [
        { s: "XAUT", w: 2.8819 }, { s: "BUIDL", w: 2.6878 }, { s: "USYC", w: 2.5264 }, { s: "EURSAFO", w: 2.5162 }, 
        { s: "USDY", w: 2.3721 }, { s: "PAXG", w: 1.5369 }, { s: "OM", w: 1.2 }, { s: "USTB", w: 0.7137 }, 
        { s: "ONDO", w: 0.6834 }, { s: "JAAA", w: 0.6522 }, { s: "EUTBL", w: 0.4615 }, { s: "HASH", w: 0.4016 }, 
        { s: "KAU", w: 0.3088 }, { s: "OUSG", w: 0.281 }, { s: "YLDS", w: 0.2782 }, { s: "SAFO", w: 0.2771 }, 
        { s: "ONYC", w: 0.2554 }, { s: "PC0000031", w: 0.2275 }, { s: "USAT", w: 0.2136 }, { s: "NOPAL", w: 0.1785 }, 
        { s: "USTBL", w: 0.1748 }, { s: "PC0000033", w: 0.1625 }, { s: "KAG", w: 0.1574 }, 
        { s: "FDIT", w: 0.1515 }, { s: "PC0000097", w: 0.134 }, { s: "CARDS", w: 0.1332 }, 
        { s: "ZBCN", w: 0.131 }, { s: "SPCXB", w: 0.1216 }, { s: "MPL", w: 0.12 }, 
        { s: "PC0000085", w: 0.1194 }, { s: "THBILL", w: 0.1174 }, { s: "PC0000023", w: 0.1145 }, { s: "ALFW", w: 0.1143 }, 
        { s: "STAC", w: 0.1071 }, { s: "PC0000015", w: 0.106 }, { s: "XAUT0", w: 0.1028 }, 
        { s: "PC0000077", w: 0.1 }, { s: "GBPSAFO", w: 0.0941 }, { s: "STRCX", w: 0.0897 }, 
        { s: "SPCXX", w: 0.0869 }, { s: "PC0000049", w: 0.0864 }, { s: "PC0000019", w: 0.08 }, 
        { s: "PC0000101", w: 0.0767 }, { s: "ACRED", w: 0.0767 }, { s: "VBILL", w: 0.0735 }, 
        { s: "GGBR", w: 0.0733 }, { s: "USDON", w: 0.0682 }, 
        { s: "XAUM", w: 0.0619 }, { s: "CPOOL", w: 0.06 }, 
        { s: "PROPC", w: 0.05 }, { s: "NXRA", w: 0.04 }, { s: "POLYX", w: 0.03 }, { s: "HIFI", w: 0.03 }, 
        { s: "CFG", w: 0.0223 }, { s: "USUAL", w: 0.0194 }, { s: "TRU", w: 0.01 }, { s: "RIO", w: 0.01 }, 
        { s: "BOSON", w: 0.01 }, { s: "CHEX", w: 0.01 }, { s: "GFI", w: 0.01 }, { s: "TOKEN", w: 0.01 }
      ]
    },
    {
      name: "TradFi",
      coins: [
        { s: "NVDAB", w: 0.1595 }, { s: "NVDAX", w: 0.1515 }, { s: "CRCLB", w: 0.1201 }, { s: "MSTRX", w: 0.1033 },
        { s: "CRCLX", w: 0.099 }, { s: "SPYX", w: 0.0872 }, { s: "QQQX", w: 0.0786 }, { s: "GOOGLB", w: 0.0695 },
        { s: "GOOGLX", w: 0.0661 }, { s: "IVVON", w: 0.0625 }, { s: "TSLAX", w: 0.0616 }, { s: "CRCLON", w: 0.0578 },
        { s: "SPYON", w: 0.0575 }, { s: "BLKGRWON", w: 0.0507 }, { s: "QQQON", w: 0.0458 }, { s: "NVDAON", w: 0.0362 },
        { s: "MAG7XON", w: 0.0337 }
      ]
    },
    {
      name: "Exchange Tokens",
      coins: [
        { s: "BNB", w: 60.9998 }, { s: "LEO", w: 8.3657 }, { s: "WBT", w: 5.9319 }, { s: "OKB", w: 1.9027 }, 
        { s: "CRO", w: 1.6866 }, { s: "HTX", w: 1.1649 }, { s: "BGB", w: 0.8419 }, { s: "GT", w: 0.7503 }, 
        { s: "NEXO", w: 0.5089 }, { s: "KCS", w: 0.3972 }, { s: "FTT", w: 0.25 }, { s: "CET", w: 0.25 }, 
        { s: "BTSE", w: 0.232 }, { s: "BP", w: 0.1626 }, { s: "MX", w: 0.1294 }, { s: "LAT", w: 0.05 }, 
        { s: "ARKM", w: 0.0439 }, { s: "NKYC", w: 0.0276 }, { s: "LCX", w: 0.0213 }, { s: "HSK", w: 0.0205 }, 
        { s: "KINE", w: 0.02 }, { s: "BCE", w: 0.0196 }, { s: "XT", w: 0.0188 }, { s: "WOO", w: 0.0175 }, 
        { s: "DETO", w: 0.0168 }, { s: "GCB", w: 0.0104 }, { s: "BSW", w: 0.01 }, { s: "HT", w: 0.01 }, 
        { s: "WRX", w: 0.01 }, { s: "B2M", w: 0.01 }, { s: "MAX", w: 0.01 }, { s: "BTR", w: 0.01 }
      ]
    },
    {
      name: "Payments & Stablecoin Infra",
      coins: [
        { s: "XRP", w: 47.8767 }, { s: "XLM", w: 3.8495 }, { s: "LTC", w: 3.1522 }, { s: "XDC", w: 0.519 }, 
        { s: "DASH", w: 0.4423 }, { s: "FXS", w: 0.25 }, { s: "LUNC", w: 0.25 }, { s: "STABLE", w: 0.2148 }, 
        { s: "ACH", w: 0.12 }, { s: "TEL", w: 0.12 }, { s: "OZA", w: 0.0847 }, { s: "ULTIMA", w: 0.0842 }, 
        { s: "NANO", w: 0.08 }, { s: "SXP", w: 0.08 }, { s: "USTC", w: 0.08 }, { s: "OMG", w: 0.06 }, 
        { s: "AIAT", w: 0.0451 }, { s: "AMP", w: 0.0414 }, { s: "DGB", w: 0.0388 }, { s: "CELO", w: 0.031 }, 
        { s: "STPT", w: 0.03 }, { s: "XNO", w: 0.0272 }, { s: "REQ", w: 0.0231 }, { s: "COTI", w: 0.0169 }, 
        { s: "PUNDIX", w: 0.0167 }, { s: "KTA", w: 0.0153 }, { s: "CRED", w: 0.0146 }, { s: "BDCA", w: 0.0129 }, 
        { s: "HUMA", w: 0.01 }, { s: "USDPT", w: 0.01 }, { s: "ECTE", w: 0.01 }, { s: "NETX", w: 0.01 }, 
        { s: "VICPAY", w: 0.01 }, { s: "PPT", w: 0.01 }, { s: "SVL", w: 0.01 }, { s: "ZPAY", w: 0.01 }, 
        { s: "WIGL", w: 0.01 }, { s: "XTP", w: 0.01 }
      ]
    },
    {
      name: "Privacy",
      coins: [
        { s: "ZEC", w: 17.7542 }, { s: "XMR", w: 7.5484 }, { s: "DCR", w: 0.1345 }, { s: "ZEN", w: 0.12 }, 
        { s: "MWC", w: 0.1067 }, { s: "RAIL", w: 0.06 }, { s: "MINA", w: 0.0556 }, { s: "TORN", w: 0.05 }, 
        { s: "ZANO", w: 0.0388 }, { s: "DUSK", w: 0.0334 }, { s: "ARRR", w: 0.0268 }, { s: "ROSE", w: 0.025 }, 
        { s: "XVG", w: 0.0229 }, { s: "XHV", w: 0.02 }, { s: "PRV", w: 0.02 }, { s: "NOCK", w: 0.0193 }, 
        { s: "EPIC", w: 0.0152 }, { s: "NYM", w: 0.014 }, { s: "FIRO", w: 0.0114 }, { s: "SCRT", w: 0.01 }, 
        { s: "AZERO", w: 0.01 }, { s: "KMD", w: 0.01 }, { s: "BCN", w: 0.01 }, { s: "XEQM", w: 0.01 }, 
        { s: "BLACKCOIN", w: 0.01 }, { s: "YEC", w: 0.01 }, { s: "XTM", w: 0.01 }, { s: "NAV", w: 0.01 }
      ]
    },
    {
      name: "Oracle",
      coins: [
        { s: "LINK", w: 5.8546 }, { s: "FLR", w: 0.3264 }, { s: "PYTH", w: 0.3125 }, { s: "WIN", w: 0.073 }, 
        { s: "RED", w: 0.0644 }, { s: "REP", w: 0.04 }, { s: "TRB", w: 0.0349 }, { s: "GLQ", w: 0.03 }, 
        { s: "MOC", w: 0.03 }, { s: "API3", w: 0.0252 }, { s: "PHA", w: 0.0249 }, { s: "BAND", w: 0.0238 }, 
        { s: "UMA", w: 0.0195 }, { s: "DIA", w: 0.0169 }, { s: "AT", w: 0.0149 }, { s: "DOS", w: 0.0113 }, 
        { s: "ON", w: 0.011 }, { s: "SUPRA", w: 0.01 }, { s: "ORAI", w: 0.01 }, { s: "NEST", w: 0.01 }, 
        { s: "SEDA", w: 0.01 }, { s: "ZKP", w: 0.01 }, { s: "PNK", w: 0.01 }
      ]
    },
    {
      name: "Storage",
      coins: [
        { s: "FIL", w: 0.3872 }, { s: "BTT", w: 0.3793 }, { s: "XCH", w: 0.35 }, { s: "STORJ", w: 0.25 }, 
        { s: "AR", w: 0.1337 }, { s: "ICNT", w: 0.0656 }, { s: "WAL", w: 0.0515 }, { s: "HOT", w: 0.0486 }, 
        { s: "KYVE", w: 0.04 }, { s: "LAMB", w: 0.03 }, { s: "SRX", w: 0.0259 }, { s: "SC", w: 0.0245 }, 
        { s: "ARDR", w: 0.02 }, { s: "DMC", w: 0.02 }, { s: "IAG", w: 0.0163 }, { s: "BZZ", w: 0.0126 }, 
        { s: "ANT", w: 0.0104 }, { s: "CESS", w: 0.01 }, { s: "CRU", w: 0.01 }, { s: "SIGNA", w: 0.01 }, 
        { s: "BLZ", w: 0.01 }
      ]
    },
    {
      name: "Compute & DePIN",
      coins: [
        { s: "HNT", w: 1.2 }, { s: "GRASS", w: 0.2656 }, { s: "GEOD", w: 0.1477 }, { s: "JASMY", w: 0.1294 }, 
        { s: "AKT", w: 0.1046 }, { s: "THETA", w: 0.0925 }, { s: "GLM", w: 0.0805 }, { s: "ATH", w: 0.0567 }, 
        { s: "IOT", w: 0.05 }, { s: "PEAQ", w: 0.0469 }, { s: "XPIN", w: 0.0333 }, { s: "IO", w: 0.0305 }, 
        { s: "XYO", w: 0.026 }, { s: "NOS", w: 0.0257 }, { s: "ANKR", w: 0.0248 }, { s: "RLC", w: 0.0246 }, 
        { s: "IOTX", w: 0.0237 }, { s: "POWR", w: 0.0235 }, { s: "SPACE", w: 0.0229 }, { s: "STAR", w: 0.0216 }, 
        { s: "MVL", w: 0.0196 }, { s: "BLESS", w: 0.0176 }, { s: "FLUX", w: 0.0158 }, { s: "SLC", w: 0.0132 }, 
        { s: "WMTX", w: 0.0127 }, { s: "ANYONE", w: 0.0115 }, { s: "NATIX", w: 0.0107 }, { s: "HONEY", w: 0.01 }, 
        { s: "DIMO", w: 0.01 }, { s: "DENT", w: 0.01 }, { s: "MOBILE", w: 0.01 }, { s: "WXM", w: 0.01 }, 
        { s: "POKT", w: 0.01 }, { s: "JCT", w: 0.01 }, { s: "RAD", w: 0.01 }, { s: "EVR", w: 0.01 }, 
        { s: "SINO", w: 0.01 }, { s: "OVR", w: 0.01 }, { s: "PINGO", w: 0.01 }, { s: "LAVA", w: 0.01 }, 
        { s: "OXT", w: 0.01 }, { s: "HOPR", w: 0.01 }, { s: "GHX", w: 0.01 }, { s: "MYST", w: 0.01 }, 
        { s: "ROAM", w: 0.01 }, { s: "OI", w: 0.01 }, { s: "DMTR", w: 0.01 }, { s: "GNUS", w: 0.01 }, 
        { s: "MNTX", w: 0.01 }
      ]
    },
    {
      name: "NFT & Metaverse",
      coins: [
        { s: "FLOW", w: 0.7 }, { s: "BLUR", w: 0.35 }, { s: "NFT", w: 0.1583 }, { s: "AXYC", w: 0.1025 }, 
        { s: "LOOKS", w: 0.08 }, { s: "DAR", w: 0.08 }, { s: "HIGH", w: 0.08 }, { s: "PROS", w: 0.0773 }, 
        { s: "NPC", w: 0.0741 }, { s: "CHZ", w: 0.0679 }, { s: "TVK", w: 0.06 }, { s: "APE", w: 0.047 }, 
        { s: "OMI", w: 0.0382 }, { s: "NFTX", w: 0.03 }, { s: "MEME", w: 0.0263 }, { s: "BIRB", w: 0.0256 }, 
        { s: "COLLECT", w: 0.0222 }, { s: "DEGO", w: 0.02 }, { s: "ME", w: 0.0177 }, { s: "PMT", w: 0.0168 }, 
        { s: "SWFTC", w: 0.0151 }, { s: "WAXP", w: 0.0145 }, { s: "AUKI", w: 0.0145 }, { s: "AIN", w: 0.0116 }, 
        { s: "ANIME", w: 0.0114 }, { s: "CHR", w: 0.0114 }, { s: "ADS", w: 0.0107 }, { s: "PYR", w: 0.01 }, 
        { s: "ALICE", w: 0.01 }, { s: "CUBE", w: 0.01 }, { s: "RARI", w: 0.01 }, { s: "X2Y2", w: 0.01 }, 
        { s: "F", w: 0.01 }, { s: "CGPT", w: 0.01 }, { s: "EMT", w: 0.01 }, { s: "ALI", w: 0.01 }, 
        { s: "DOOD", w: 0.01 }, { s: "RARE", w: 0.01 }, { s: "YOCHI", w: 0.01 }, { s: "PNKSTR", w: 0.01 }, 
        { s: "VEE", w: 0.01 }, { s: "OTO", w: 0.01 }, { s: "LYXE", w: 0.01 }, { s: "QUOTRON", w: 0.01 }, 
        { s: "LMWR", w: 0.01 }, { s: "HANA", w: 0.01 }
      ]
    },
    {
      name: "Liquid Staking & Restaking",
      coins: [
        { s: "STRX", w: 2.4095 }, { s: "LDO", w: 2.2 }, { s: "ETHFI", w: 1.2 }, { s: "SN0", w: 1.0734 }, 
        { s: "SUSDE", w: 0.774 }, { s: "CLBTC", w: 0.6931 }, { s: "KHYPE", w: 0.6103 }, { s: "RPL", w: 0.5 }, 
        { s: "BUSD0", w: 0.4617 }, { s: "SUSDAI", w: 0.414 }, { s: "LSETH", w: 0.3974 }, { s: "SSV", w: 0.35 }, 
        { s: "REZ", w: 0.25 }, { s: "STKAAVE", w: 0.2351 }, { s: "OSETH", w: 0.2274 }, { s: "DFDVSOL", w: 0.2156 }, 
        { s: "LIQUIDETH", w: 0.2123 }, { s: "STHYPE", w: 0.1632 }, { s: "SAVAX", w: 0.1309 }, { s: "SWELL", w: 0.12 }, 
        { s: "OMNI", w: 0.12 }, { s: "LBTC", w: 0.1155 }, { s: "EETH", w: 0.114 }, { s: "SENA", w: 0.11 }, 
        { s: "PSOL", w: 0.0992 }, { s: "VSOL", w: 0.0785 }, { s: "JSOL", w: 0.0773 }, { s: "EIGEN", w: 0.0754 }, 
        { s: "UNIBTC", w: 0.0636 }, { s: "CDCETH", w: 0.0634 }, { s: "BBSOL", w: 0.06 }, { s: "ETHX", w: 0.0587 }, 
        { s: "SBTC", w: 0.0554 }, { s: "SD", w: 0.05 }, { s: "FIS", w: 0.05 }, { s: "BR", w: 0.05 }, 
        { s: "XSOLVBTC", w: 0.0437 }, { s: "GTSOL", w: 0.0437 }, { s: "STXRP", w: 0.0404 }, { s: "PSTAKE", w: 0.04 }, 
        { s: "TETH", w: 0.038 }, { s: "SUSN", w: 0.037 }, { s: "SUSDX", w: 0.0349 }, { s: "HASUI", w: 0.0331 }, 
        { s: "SWISE", w: 0.03 }, { s: "HSOL", w: 0.0286 }, { s: "VKHYPE", w: 0.0282 }, { s: "ASBNB", w: 0.0253 }, 
        { s: "STBTC", w: 0.0224 }, { s: "SUSDAT", w: 0.0209 }, { s: "VSUI", w: 0.0202 }, { s: "LBR", w: 0.02 }, 
        { s: "SUPEROETHB", w: 0.0163 }, { s: "STZIG", w: 0.013 }, { s: "ASUSDF", w: 0.0126 }, { s: "ANKRETH", w: 0.0125 }, 
        { s: "KERNEL", w: 0.012 }, { s: "STONE", w: 0.0117 }, { s: "XSTRK", w: 0.0103 }, { s: "LAYER", w: 0.01 }, 
        { s: "PUFFER", w: 0.01 }, { s: "SPOL", w: 0.01 }, { s: "SVBTC", w: 0.01 }, { s: "HYLOSOL", w: 0.01 }, 
        { s: "HLHYPE", w: 0.01 }, { s: "HGRAM", w: 0.01 }, { s: "SFLR", w: 0.01 }, { s: "STNXM", w: 0.01 }, 
        { s: "BGSOL", w: 0.01 }, { s: "EBTC", w: 0.01 }, { s: "KMHYPE", w: 0.01 }, { s: "TAVAX", w: 0.01 }
      ]
    },
    {
      name: "Derivatives",
      coins: [
        { s: "HYPE", w: 17.1818 }, { s: "INJ", w: 0.5091 }, { s: "DRV", w: 0.3595 }, { s: "AWE", w: 0.082 }, 
        { s: "GNS", w: 0.08 }, { s: "GMX", w: 0.0747 }, { s: "SNX", w: 0.0671 }, { s: "DYDX", w: 0.0464 }, 
        { s: "FT", w: 0.0417 }, { s: "DPX", w: 0.04 }, { s: "GWEI", w: 0.0308 }, { s: "LYRA", w: 0.03 }, 
        { s: "DEEP", w: 0.0254 }, { s: "APEX", w: 0.0222 }, { s: "MUX", w: 0.022 }, { s: "AVNT", w: 0.0172 }, 
        { s: "GRVT", w: 0.0156 }, { s: "AEVO", w: 0.0136 }, { s: "BASED", w: 0.0124 }, { s: "HOHM", w: 0.0118 }, 
        { s: "ORDER", w: 0.01 }, { s: "PERP", w: 0.01 }, { s: "RBN", w: 0.01 }, { s: "PREMIA", w: 0.01 }, 
        { s: "LVL", w: 0.01 }, { s: "HEGIC", w: 0.01 }, { s: "TRADOOR", w: 0.01 }, { s: "STRIKE", w: 0.01 }, 
        { s: "MYX", w: 0.01 }, { s: "ROLL", w: 0.01 }, { s: "MCB", w: 0.01 }, { s: "CTX", w: 0.01 }, 
        { s: "PIKA", w: 0.01 }, { s: "BUBI", w: 0.01 }, { s: "GAINS", w: 0.01 }, { s: "SYMM", w: 0.01 }, 
        { s: "PRCL", w: 0.01 }
      ]
    },
    {
      name: "DEX",
      coins: [
        { s: "UNI", w: 2.9275 }, { s: "PUMP", w: 1.3145 }, { s: "ASTER", w: 1.0099 }, { s: "CAKE", w: 0.519 }, 
        { s: "OSMO", w: 0.35 }, { s: "AERO", w: 0.3209 }, { s: "FLIP", w: 0.25 }, { s: "CRV", w: 0.2042 }, 
        { s: "GNO", w: 0.1804 }, { s: "RUNE", w: 0.1533 }, { s: "INST", w: 0.15 }, { s: "MET", w: 0.0987 }, 
        { s: "FF", w: 0.0915 }, { s: "EDGE", w: 0.0844 }, { s: "B", w: 0.0796 }, { s: "COW", w: 0.0791 }, 
        { s: "1INCH", w: 0.072 }, { s: "ZRX", w: 0.0545 }, { s: "ASTRO", w: 0.05 }, { s: "SUSHI", w: 0.0379 }, 
        { s: "DODO", w: 0.0334 }, { s: "MMT", w: 0.0286 }, { s: "NEX", w: 0.0283 }, { s: "KAVA", w: 0.0272 }, 
        { s: "HDX", w: 0.0248 }, { s: "O", w: 0.0238 }, { s: "VELO", w: 0.0228 }, { s: "LCS", w: 0.0225 }, 
        { s: "VVS", w: 0.0219 }, { s: "STON", w: 0.0211 }, { s: "LON", w: 0.018 }, { s: "KNC", w: 0.0179 }, 
        { s: "ELEPHANT", w: 0.016 }, { s: "CETUS", w: 0.0145 }, { s: "QIE", w: 0.0135 }, { s: "EKUBO", w: 0.0121 }, 
        { s: "RHEA", w: 0.0112 }, { s: "NOW", w: 0.0109 }, { s: "BAL", w: 0.01 }, { s: "JOE", w: 0.01 }, 
        { s: "HFT", w: 0.01 }, { s: "RAM", w: 0.01 }, { s: "TX", w: 0.01 }, { s: "WET", w: 0.01 }, 
        { s: "AQUA", w: 0.01 }, { s: "ADO", w: 0.01 }, { s: "EPS", w: 0.01 }, { s: "H2O", w: 0.01 }, 
        { s: "SAUCE", w: 0.01 }, { s: "M87", w: 0.01 }, { s: "HERA", w: 0.01 }, { s: "INX", w: 0.01 }, 
        { s: "ANY", w: 0.01 }, { s: "PEAR", w: 0.01 }, { s: "SDEX", w: 0.01 }, { s: "PNG", w: 0.01 }, 
        { s: "THE", w: 0.01 }, { s: "SPDR", w: 0.01 }, { s: "MIN", w: 0.01 }, { s: "MBC", w: 0.01 }, 
        { s: "HDN", w: 0.01 }
      ]
    },
    {
      name: "Lending",
      coins: [
        { s: "SKY", w: 1.8 }, { s: "AAVE", w: 1.4913 }, { s: "MORPHO", w: 1.0599 }, { s: "OHM", w: 0.2001 }, 
        { s: "JST", w: 0.18 }, { s: "LQTY", w: 0.12 }, { s: "SILO", w: 0.12 }, { s: "CAP", w: 0.1068 }, 
        { s: "COMP", w: 0.105 }, { s: "SYRUP", w: 0.0792 }, { s: "SPK", w: 0.0553 }, { s: "FOLKS", w: 0.0494 }, 
        { s: "XVS", w: 0.039 }, { s: "LISTA", w: 0.0338 }, { s: "CT", w: 0.0282 }, { s: "COINDEPO", w: 0.0268 }, 
        { s: "CLO", w: 0.0218 }, { s: "BNT", w: 0.0181 }, { s: "ZEST", w: 0.0152 }, { s: "EUL", w: 0.0146 }, 
        { s: "RDNT", w: 0.01 }, { s: "GEAR", w: 0.01 }, { s: "WELL", w: 0.01 }, { s: "QI", w: 0.01 }, 
        { s: "ALPACA", w: 0.01 }, { s: "CREAM", w: 0.01 }, { s: "DF", w: 0.01 }, { s: "DOLO", w: 0.01 }, 
        { s: "WISE", w: 0.01 }, { s: "EVAA", w: 0.01 }, { s: "DEBIT", w: 0.01 }, { s: "XRS", w: 0.01 }, 
        { s: "HTM", w: 0.01 }, { s: "AVL", w: 0.01 }, { s: "SEND", w: 0.01 }, { s: "NAVX", w: 0.01 }, 
        { s: "GROVE", w: 0.01 }, { s: "SAVE", w: 0.01 }
      ]
    },
    {
      name: "Yield & Vaults",
      coins: [
        { s: "ENA", w: 1.7795 }, { s: "PENDLE", w: 0.1763 }, { s: "CVX", w: 0.0795 }, { s: "ALCX", w: 0.06 }, 
        { s: "YFI", w: 0.0516 }, { s: "AUTO", w: 0.0475 }, { s: "KP3R", w: 0.04 }, { s: "SOMM", w: 0.03 }, 
        { s: "RGT", w: 0.03 }, { s: "ATV111", w: 0.0221 }, { s: "XDP", w: 0.0124 }, { s: "IDLE", w: 0.0103 }, 
        { s: "BIFI", w: 0.01 }, { s: "BADGER", w: 0.01 }, { s: "FARM", w: 0.01 }, { s: "VSP", w: 0.01 }, 
        { s: "APY", w: 0.01 }, { s: "ICE", w: 0.01 }, { s: "BEL", w: 0.01 }, { s: "SDT", w: 0.01 }, 
        { s: "CATE", w: 0.01 }, { s: "BERASTONE", w: 0.01 }
      ]
    },
    {
      name: "Bridge & Interop",
      coins: [
        { s: "W", w: 1.8 }, { s: "QNT", w: 1.7526 }, { s: "ZRO", w: 0.3887 }, { s: "STG", w: 0.35 }, 
        { s: "SOON", w: 0.113 }, { s: "DBR", w: 0.1019 }, { s: "ZAMA", w: 0.0937 }, { s: "SYN", w: 0.08 }, 
        { s: "CACAO", w: 0.08 }, { s: "HOP", w: 0.05 }, { s: "REN", w: 0.05 }, { s: "NEXT", w: 0.04 }, 
        { s: "T", w: 0.0393 }, { s: "AXL", w: 0.032 }, { s: "NOM", w: 0.03 }, { s: "ACX", w: 0.0289 }, 
        { s: "BRIDGE", w: 0.0247 }, { s: "MULTI", w: 0.02 }, { s: "INTR", w: 0.02 }, { s: "AION", w: 0.02 }, 
        { s: "HYPER", w: 0.0114 }, { s: "ICX", w: 0.01 }, { s: "ERA", w: 0.01 }, { s: "PARTI", w: 0.01 }, 
        { s: "QUID", w: 0.01 }, { s: "CYC", w: 0.01 }, { s: "THAT", w: 0.01 }
      ]
    },
    {
      name: "Wallet & Infra",
      coins: [
        { s: "BDX", w: 0.5178 }, { s: "MASK", w: 0.35 }, { s: "WAVES", w: 0.35 }, { s: "C98", w: 0.25 }, 
        { s: "ZIL", w: 0.25 }, { s: "ENS", w: 0.121 }, { s: "IOST", w: 0.12 }, { s: "TWT", w: 0.0974 }, 
        { s: "SFP", w: 0.0811 }, { s: "CRX", w: 0.074 }, { s: "CKB", w: 0.0644 }, { s: "ONE", w: 0.0621 }, 
        { s: "SAFE", w: 0.0472 }, { s: "UNT", w: 0.0416 }, { s: "FRONT", w: 0.04 }, { s: "EXOD", w: 0.0361 }, 
        { s: "GAL", w: 0.0326 }, { s: "MATH", w: 0.03 }, { s: "ID", w: 0.0283 }, { s: "DG", w: 0.0267 }, 
        { s: "ARK", w: 0.0266 }, { s: "MTX", w: 0.0255 }, { s: "LSK", w: 0.0218 }, { s: "NOXO", w: 0.0198 }, 
        { s: "CTSI", w: 0.0168 }, { s: "TPT", w: 0.0156 }, { s: "WCT", w: 0.0121 }, { s: "LIGHT", w: 0.0116 }, 
        { s: "KDA", w: 0.01 }, { s: "NKN", w: 0.01 }, { s: "OCT", w: 0.01 }, { s: "TRIA", w: 0.01 }, 
        { s: "WALLET", w: 0.01 }, { s: "ALPH", w: 0.01 }
      ]
    },
    {
      name: "Data & Indexing",
      coins: [
        { s: "LIT", w: 0.6319 }, { s: "ONT", w: 0.25 }, { s: "NU", w: 0.15 }, { s: "GRT", w: 0.1476 }, 
        { s: "IOTA", w: 0.1113 }, { s: "TRAC", w: 0.1003 }, { s: "CQT", w: 0.08 }, { s: "INDEX", w: 0.08 }, 
        { s: "CVC", w: 0.05 }, { s: "SUB", w: 0.04 }, { s: "MASA", w: 0.04 }, { s: "DATA", w: 0.0212 }, 
        { s: "FOAM", w: 0.02 }, { s: "ROOK", w: 0.02 }, { s: "CARV", w: 0.016 }, { s: "SQD", w: 0.0124 }, 
        { s: "RSS3", w: 0.01 }, { s: "SOUL", w: 0.01 }, { s: "AVAIL", w: 0.01 }
      ]
    },
    {
      name: "Social",
      coins: [
        { s: "SWOP", w: 0.05 }, { s: "LBC", w: 0.03 }, { s: "HIGHER", w: 0.03 }, { s: "KAITO", w: 0.0262 }, 
        { s: "SNT", w: 0.0246 }, { s: "STEEM", w: 0.0233 }, { s: "BLURT", w: 0.02 }, { s: "BBS", w: 0.02 }, 
        { s: "XCAD", w: 0.02 }, { s: "REAL", w: 0.0177 }, { s: "ZORA", w: 0.0164 }, { s: "HIVE", w: 0.0156 }, 
        { s: "DEGEN", w: 0.015 }, { s: "LUCA", w: 0.0118 }, { s: "AUDIO", w: 0.0117 }, { s: "MY", w: 0.0108 }, 
        { s: "CYBER", w: 0.01 }, { s: "DESO", w: 0.01 }, { s: "COOKIE", w: 0.01 }, { s: "VINE", w: 0.01 }, 
        { s: "RLY", w: 0.01 }, { s: "WHALE", w: 0.01 }, { s: "LOUD", w: 0.01 }, { s: "ANTFUN", w: 0.01 }, 
        { s: "EAT", w: 0.01 }, { s: "BOX", w: 0.01 }, { s: "CAW", w: 0.01 }, { s: "BIC", w: 0.01 }, 
        { s: "ACS", w: 0.01 }, { s: "JMPT", w: 0.01 }, { s: "LYX", w: 0.01 }, { s: "CGN", w: 0.01 }, 
        { s: "SBD", w: 0.01 }, { s: "WWB", w: 0.01 }, { s: "CRTS", w: 0.01 }
      ]
    },
    {
      name: "Move-to-Earn & Health",
      coins: [
        { s: "GMT", w: 0.35 }, { s: "GST", w: 0.05 }, { s: "RSC", w: 0.04 }, { s: "FITFI", w: 0.03 }, 
        { s: "LYM", w: 0.03 }, { s: "AME", w: 0.02 }, { s: "DEFIT", w: 0.02 }, { s: "VITA", w: 0.02 }, 
        { s: "CALO", w: 0.02 }, { s: "MED", w: 0.0141 }, { s: "SWEAT", w: 0.01 }, { s: "SOLVE", w: 0.01 }, 
        { s: "GENE", w: 0.01 }, { s: "WLKN", w: 0.01 }, { s: "MOOV", w: 0.01 }, { s: "HAVA", w: 0.01 }, 
        { s: "HP", w: 0.01 }, { s: "GALEON", w: 0.01 }
      ]
    },
    {
      name: "Bitcoin Ecosystem",
      coins: [
        { s: "BCH", w: 3.7275 }, { s: "CORE", w: 2 }, { s: "BSV", w: 0.8 }, { s: "SATS", w: 0.5 }, 
        { s: "STX", w: 0.3389 }, { s: "FB", w: 0.15 }, { s: "MUBI", w: 0.08 }, { s: "ALEX", w: 0.06 }, 
        { s: "KEEP", w: 0.06 }, { s: "DOG", w: 0.0599 }, { s: "CATS", w: 0.05 }, { s: "ORDI", w: 0.0468 }, 
        { s: "RATS", w: 0.04 }, { s: "WELSH", w: 0.04 }, { s: "MERL", w: 0.038 }, { s: "NAT", w: 0.03 }, 
        { s: "B2", w: 0.0195 }, { s: "PUPS", w: 0.01 }, { s: "BITCOIN", w: 0.01 }, { s: "VELAR", w: 0.01 }, 
        { s: "MIM", w: 0.01 }
      ]
    },
    {
      name: "Solana Ecosystem",
      coins: [
        { s: "USDG", w: 2.5427 }, { s: "USDGO", w: 1.2334 }, { s: "SOFID", w: 0.765 }, { s: "EURCV", w: 0.7012 }, 
        { s: "JUP", w: 0.6653 }, { s: "SYRUPUSDC", w: 0.65 }, { s: "JLP", w: 0.621 }, { s: "PSTUSDC", w: 0.4404 }, 
        { s: "DRIFT", w: 0.35 }, { s: "RAY", w: 0.343 }, { s: "FBTC", w: 0.3095 }, { s: "USDTB", w: 0.3074 }, 
        { s: "WYLDS", w: 0.218 }, { s: "USX", w: 0.1852 }, { s: "WLFI", w: 0.1745 }, { s: "GTBTC", w: 0.1707 }, 
        { s: "CASH", w: 0.1412 }, { s: "FLUID", w: 0.1265 }, { s: "KMNO", w: 0.1201 }, { s: "MNDE", w: 0.12 }, 
        { s: "BORG", w: 0.1044 }, { s: "BC", w: 0.0976 }, { s: "BAT", w: 0.0967 }, { s: "JTO", w: 0.0956 }, 
        { s: "CHFAU", w: 0.0936 }, { s: "FIDA", w: 0.08 }, { s: "SAMO", w: 0.08 }, { s: "MOTHER", w: 0.08 }, 
        { s: "JLUSDGO", w: 0.076 }, { s: "2Z", w: 0.0699 }, { s: "SKR", w: 0.0666 }, { s: "USDU", w: 0.0622 }, 
        { s: "ORCA", w: 0.0613 }, { s: "META", w: 0.0574 }, 
        { s: "SOETH", w: 0.056 }, { s: "BRSRV", w: 0.0508 }, { s: "SIGMA", w: 0.05 }, 
        { s: "STEP", w: 0.05 }, { s: "STONK", w: 0.0488 }, { s: "BRZ", w: 0.0478 }, 
        { s: "ARX", w: 0.0438 }, { s: "CHIP", w: 0.0437 }, { s: "PRIZE", w: 0.0435 }, { s: "HOME", w: 0.0408 }, 
        { s: "SLND", w: 0.04 }, { s: "MANEKI", w: 0.04 }, { s: "XBTC", w: 0.0384 }, { s: "WXRP", w: 0.0376 }, 
        { s: "JELLYJELLY", w: 0.0366 }, { s: "RIF", w: 0.0352 }, { s: "ORE", w: 0.0351 }, 
        { s: "ANTX", w: 0.0346 }, { s: "MXSOL", w: 0.0345 }, { s: "CX", w: 0.0342 }, 
        { s: "MNGO", w: 0.0334 }, { s: "FIGHT", w: 0.0311 }, { s: "BIO", w: 0.0299 }, { s: "GIGA", w: 0.0132 }, 
        { s: "TNSR", w: 0.01 }, { s: "ZEUS", w: 0.01 }, { s: "PONKE", w: 0.01 }, { s: "RETARDIO", w: 0.01 }, 
        { s: "ATLAS", w: 0.01 }, { s: "WEN", w: 0.01 }, { s: "FWOG", w: 0.01 }, { s: "POLIS", w: 0.01 }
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
