/* v2 data-layer tests: sector mapping + config placeholders. */
const sectors = require("../assets/sectors-data.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };

ok("25 sectors", sectors.length === 25);
const total = sectors.reduce((a, s) => a + s.coins.length, 0);
ok("400+ coins mapped (" + total + ")", total >= 400);
const seen = new Set(); let dup = 0;
for (const s of sectors) for (const c of s.coins) { if (seen.has(c.s)) dup++; seen.add(c.s); }
ok("no duplicate tickers", dup === 0);
ok("all weights positive", sectors.every(s => s.coins.every(c => c.w > 0 && isFinite(c.w))));
ok("tickers are base symbols", sectors.every(s => s.coins.every(c => /^[A-Z0-9]+$/.test(c.s))));
ok("every sector has 10+ coins", sectors.every(s => s.coins.length >= 10));

// Cap-weighted helper logic mirror: 20% per-coin cap keeps whale from dominating
const capW = (items,key)=>{ if(!items.length)return 0;
        let ws=items.map(x=>x.w); const cap=0.20;
        for(let iter=0;iter<20;iter++){const tot=ws.reduce((a,w)=>a+w,0)||1; ws=ws.map(w=>w/tot);
          const over=ws.map((w,i)=>w>cap?i:-1).filter(i=>i>=0); if(!over.length)break;
          let excess=0; for(const i of over){excess+=ws[i]-cap;ws[i]=cap;}
          const under=ws.map((w,i)=>w<cap?i:-1).filter(i=>i>=0); if(!under.length)break;
          const underTot=under.reduce((a,i)=>a+ws[i],0)||1;
          for(const i of under)ws[i]+=excess*(ws[i]/underTot); }
        const tot=ws.reduce((a,w)=>a+w,0)||1;
        return items.reduce((a,x,i)=>a+(ws[i]/tot)*x[key],0); };
const skewed = [{ w: 1000, h1: 50 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }, { w: 1, h1: 0 }];
ok("cap-weighted caps whale coin", capW(skewed, "h1") < 20);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
