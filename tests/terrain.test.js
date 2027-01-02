/* v4.2 terrain + pages tests: pure field math, pacing, content data. */
const T = require("../assets/terrain.js");
const P = require("../assets/pages.js");
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : (fail++, console.log("FAIL:", name)); };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

/* height field: finite, floored, continuous in time (no jumps) */
let finite = true, floored = true, maxJump = 0;
for (let x = 0; x < 60; x += 3) for (let z = 0; z < 32; z += 2) {
  const h = T.heightAt(x, z, 1.7);
  if (!isFinite(h)) finite = false;
  if (h < 0.04) floored = false;
  maxJump = Math.max(maxJump, Math.abs(T.heightAt(x, z, 1.7 + 1 / 30) - h));
}
ok("heights finite", finite);
ok("heights floored at 0.04", floored);
ok("continuous in time (per-frame delta small)", maxJump < 0.05);
ok("heights animate (t changes field)",
  Math.abs(T.heightAt(20, 10, 0) - T.heightAt(20, 10, 5)) > 0.01);

/* center trench: row at depth center is far lower than neighbours */
const trench = T.heightAt(30, 15.5, 0);
const beside = Math.max(T.heightAt(30, 13, 0), T.heightAt(30, 18, 0));
ok("center trench cuts height", trench < beside * 0.5);

/* edge taper: front/back rows sink vs mid-depth at same x (off-trench) */
ok("depth-edge taper", T.heightAt(10, 0.5, 0) < T.heightAt(10, 10, 0) + 0.6);

/* Gaussian peaks raise their neighbourhood */
ok("peak raises terrain", T.heightAt(15, 9, 0) > T.heightAt(15, 2, 0));
ok("peaks breathe", Math.abs(T.heightAt(15, 9, 0) -
  T.heightAt(15, 9, Math.PI / 1.3)) > 0.05);
ok("v4.4 back peaks fill upper corners",
  T.PEAKS.length === 6 && T.heightAt(7, 3, 0) > T.heightAt(7, 14, 0) &&
  T.heightAt(58, 2, 0) > T.heightAt(58, 14, 0));

/* color ramp endpoints + monotonic warmth */
const c0 = T.colorRamp(0), c1 = T.colorRamp(1.55), cm = T.colorRamp(0.62);
ok("ramp low = deep navy-violet", near(c0[0], 0x14 / 255, 0.01) && near(c0[2], 0x38 / 255, 0.01));
ok("ramp tallest = pale grey-pink", c1[0] > 0.85 && c1[2] > 0.75);
ok("ramp mid is teal-ish", cm[1] > 0.5 && cm[2] > 0.5);
ok("ramp cream before orange", T.colorRamp(0.93)[0] > 0.9 &&
  T.colorRamp(1.24)[1] < 0.6);
ok("ramp clamps above", T.colorRamp(99)[0] > 0.85);

/* lerp + pacing */
ok("lerp 0.05 step", near(T.lerp(0, 1, 0.05), 0.05));
let p = T.pace(1000, 0, 1000 / 30);
ok("pace first frame renders", p.wait === 0 && p.deadline > 1000);
p = T.pace(1010, 1033.3, 1000 / 30);
ok("pace waits for deadline", p.wait > 20 && p.deadline === 1033.3);
p = T.pace(1033, 1033.3, 1000 / 30);
ok("pace renders at deadline, phase-locked",
  p.wait === 0 && near(p.deadline, 1033.3 + 1000 / 30, 0.01));
p = T.pace(5000, 1033.3, 1000 / 30);
ok("pace resyncs when >2 budgets behind", p.wait === 0 && p.deadline > 5000);

/* grid selection */
const d = T.gridFor(1440, false), m = T.gridFor(390, true);
ok("desktop grid 60x32@30fps dpr2", d.cols === 60 && d.rows === 32 && d.fps === 30 && d.dprCap === 2);
ok("mobile grid 36x20@24fps dpr1.5", m.cols === 36 && m.rows === 20 && m.fps === 24 && m.dprCap === 1.5);
ok("narrow desktop uses mobile grid", T.gridFor(800, false).cols === 36);

/* pages data: 14 guides, unique slugs, real sections, compares, legal */
ok("14 guides", P.GUIDES.length === 14);
ok("guide slugs unique", new Set(P.GUIDES.map(g => g.slug)).size === 14);
ok("guides have sections+faq+tool", P.GUIDES.every(g =>
  g.sections.length >= 4 && g.faq.length >= 2 && g.tool && g.short.length > 60));
ok("3 compare pages with rows", P.COMPARES.length === 3 &&
  P.COMPARES.every(c => c.rows.length >= 5 && c.note.length > 60));
ok("guides have topic/author/updated metadata",
  P.GUIDES.every(g => g.topic && g.author && /^\d{4}-\d{2}-\d{2}$/.test(g.updated)));
ok("guide topics cover filters",
  ["Order flow", "Profiles", "Screeners", "Risk"]
    .every(t => P.GUIDES.some(g => g.topic === t)));
ok("legal/about pages present",
  ["about", "contact", "disclaimer", "privacy", "corrections"]
    .every(k => P.PAGES[k] && P.PAGES[k].sections.length >= 3));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
