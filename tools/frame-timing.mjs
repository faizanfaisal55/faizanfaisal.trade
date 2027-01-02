import puppeteer from "puppeteer";
import { spawn } from "node:child_process";
const server = spawn("python3",["-m","http.server","8768","--bind","127.0.0.1"],{cwd:process.cwd(),stdio:"ignore"});
await new Promise(r=>setTimeout(r,700));
const browser = await puppeteer.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"]});
async function measure(name, vp, kick){
  const page = await browser.newPage();
  await page.setViewport(vp);
  await page.goto("http://127.0.0.1:8768/index.html#/",{waitUntil:"domcontentloaded"});
  if(kick){ await new Promise(r=>setTimeout(r,1200)); await page.evaluate(()=>dispatchEvent(new Event("pointerdown"))); }
  await page.waitForFunction(()=>window.__fftTerrainStats && window.__fftTerrainStats.frames>5,{timeout:15000});
  const t0 = await page.evaluate(()=>({frames:window.__fftTerrainStats.frames,now:performance.now()}));
  await new Promise(r=>setTimeout(r,6000));
  const s = await page.evaluate(()=>window.__fftTerrainStats);
  const d=[...s.deltas].sort((a,b)=>a-b);
  const q=p=>d.length?+d[Math.min(d.length-1,Math.floor(p*d.length))].toFixed(1):null;
  console.log(name, JSON.stringify({mode:s.mode,grid:s.cols+"x"+s.rows,fpsCap:s.fpsCap,frames:s.frames,
    framesIn6s:s.frames-t0.frames,effFps:+((s.frames-t0.frames)/6).toFixed(1),
    deltaMedian:q(.5),deltaP95:q(.95),deltaMax:d.length?+d[d.length-1].toFixed(1):null,degraded:s.degraded,running:s.running}));
  await page.close();
}
{ const p=await browser.newPage(); await p.goto("about:blank");
  console.log("blank rAF/3s", await p.evaluate(()=>new Promise(res=>{let n=0;const t0=performance.now();
    const f=()=>{n++; if(performance.now()-t0<3000) requestAnimationFrame(f); else res(n)}; requestAnimationFrame(f);})));
  await p.close(); }
await measure("desktop-1440",{width:1440,height:900,deviceScaleFactor:1},false);
await measure("mobile-390",{width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true},true);
await browser.close(); server.kill();
