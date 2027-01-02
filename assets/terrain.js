/* Faizan Faisal Trades v4.4 — animated voxel hero terrain.
   Own dependency-free implementation of the reference technique:
   one instanced draw call of boxes, procedural sine + Gaussian-peak
   heights as a continuous function of time (no discrete states, so
   nothing ever jumps), center trench, edge taper, 5-stop color ramp,
   fog into the page background, phase-locked 30fps (24 mobile) cap,
   DPR cap 2 / 1.5, pointer parallax lerped at 0.05/frame, pause
   offscreen/hidden, auto-degrade to a static frame after repeated
   slow frames, one static frame under prefers-reduced-motion,
   deferred start + 1.2s fade-in. Canvas2D fallback with the same
   motion when WebGL is unavailable. No CDN, works offline. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.FFT_TERRAIN = api;
})(typeof self !== "undefined" ? self : null, function () {
  "use strict";

  /* ---------- pure field math (shared by WebGL, fallback, tests) ---------- */
  const PEAKS = [ /* centers in 60x32 reference space: x, z, amplitude.
     v4.4: back-left/back-right peaks added and the whole ridge raised
     so terrain crosses behind all four headline lines, including the
     upper-right that was empty black in v4.3. */
    [15, 9, 0.88], [46, 19, 0.55], [32, 6, 0.75], [52, 5, 0.9],
    [7, 3, 0.72], [58, 2, 0.82]
  ];
  const RAMP = ["#141038", "#2743E8", "#0FB8B8", "#FFD9A0", "#FF7A1A", "#FFB3C8"]
    .map(h => [parseInt(h.slice(1, 3), 16) / 255,
               parseInt(h.slice(3, 5), 16) / 255,
               parseInt(h.slice(5, 7), 16) / 255]);

  /* Height at reference-space coords (x in 0..59, z in 0..31), time t sec. */
  function heightAt(x, z, t) {
    let h = 0.33 * Math.sin(0.27 * x + 0.6 * t) * Math.cos(0.30 * z - 0.4 * t)
          + 0.24 * Math.sin(0.10 * x - 0.3 * t + 0.07 * z) + 0.5;
    h *= 0.5 + 0.5 * (1 - Math.abs(z - 15.5) / 16); /* depth-edge taper */
    for (let i = 0; i < PEAKS.length; i++) {
      const p = PEAKS[i], dx = x - p[0], dz = 1.4 * (z - p[1]);
      h += p[2] * Math.exp(-(dx * dx + dz * dz) / 10) *
           (0.8 + 0.2 * Math.sin(1.3 * t + p[0])); /* breathing peaks */
    }
    if (Math.abs(z - 15.5) < 0.6) h *= 0.12; /* center trench */
    return Math.max(0.04, h);
  }
  /* 6-stop visual ramp at h/1.55 clamped; returns [r,g,b] 0..1. */
  function colorRamp(h) {
    const k = Math.min(0.999, Math.max(0, h / 1.55)) * 5;
    const i = Math.floor(k), f = k - i, a = RAMP[i], b = RAMP[i + 1];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f,
            a[2] + (b[2] - a[2]) * f];
  }
  const lerp = (cur, target, f) => cur + (target - cur) * f;
  /* Phase-locked frame pacing: next deadline from the previous one,
     resync only when more than 2 budgets behind. Returns ms to wait
     (<=0 means render now) and the new deadline. */
  function pace(now, deadline, budget) {
    if (!deadline || now - deadline > budget * 2) return { wait: 0, deadline: now + budget };
    if (now < deadline - 0.5) return { wait: deadline - now, deadline };
    return { wait: 0, deadline: deadline + budget };
  }
  const gridFor = (w, coarse) =>
    (w < 860 || coarse) ? { cols: 36, rows: 20, cell: 0.95, fps: 24, dprCap: 1.5, fov: 55 }
                        : { cols: 60, rows: 32, cell: 0.6, fps: 30, dprCap: 2, fov: 42 };

  const pure = { PEAKS, RAMP, heightAt, colorRamp, lerp, pace, gridFor };
  if (typeof document === "undefined") return Object.assign({ mount: null }, pure);

  /* ---------- tiny mat4 helpers ---------- */
  function perspective(fovDeg, aspect, near, far) {
    const f = 1 / Math.tan(fovDeg * Math.PI / 360), nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0,
            0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }
  function lookAt(eye, center, up) {
    let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz,
        xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
            -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
            -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
            -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1];
  }
  function multiply(a, b) { /* a*b, column-major */
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] +
                     a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }

  const VERT = `
    attribute vec3 aPos; attribute vec3 aNorm; attribute vec2 aCell;
    uniform float uTime; uniform mat4 uMVP; uniform vec2 uGrid; uniform float uCell;
    varying vec3 vColor; varying vec3 vNorm; varying vec3 vWorld;
    float heightAt(vec2 p, float t){
      float h = 0.33*sin(0.27*p.x + 0.6*t)*cos(0.30*p.y - 0.4*t)
              + 0.24*sin(0.10*p.x - 0.3*t + 0.07*p.y) + 0.5;
      h *= 0.5 + 0.5*(1.0 - abs(p.y - 15.5)/16.0);
      vec4 pk[6];
      pk[0]=vec4(15.,9.,0.88,15.); pk[1]=vec4(46.,19.,0.55,46.);
      pk[2]=vec4(32.,6.,0.75,32.); pk[3]=vec4(52.,5.,0.9,52.);
      pk[4]=vec4(7.,3.,0.72,7.); pk[5]=vec4(58.,2.,0.82,58.);
      for(int i=0;i<6;i++){
        vec2 d = vec2(p.x-pk[i].x, 1.4*(p.y-pk[i].y));
        h += pk[i].z*exp(-dot(d,d)/10.0)*(0.8+0.2*sin(1.3*t+pk[i].w));
      }
      if(abs(p.y-15.5) < 0.6) h *= 0.12;
      return max(0.04, h);
    }
    vec3 ramp(float h){
      float k = clamp(h/1.55, 0.0, 0.999)*5.0;
      vec3 c0=vec3(0.078,0.063,0.220), c1=vec3(0.153,0.263,0.910),
           c2=vec3(0.059,0.722,0.722), c3=vec3(1.0,0.851,0.627),
           c4=vec3(1.0,0.478,0.102), c5=vec3(1.0,0.702,0.784);
      if(k<1.0) return mix(c0,c1,k);
      if(k<2.0) return mix(c1,c2,k-1.0);
      if(k<3.0) return mix(c2,c3,k-2.0);
      if(k<4.0) return mix(c3,c4,k-3.0);
      return mix(c4,c5,k-4.0);
    }
    void main(){
      vec2 ref = vec2(aCell.x/(uGrid.x-1.0)*59.0, aCell.y/(uGrid.y-1.0)*31.0);
      float h = heightAt(ref, uTime);
      vec3 world = vec3((aCell.x-(uGrid.x-1.0)/2.0)*uCell + aPos.x*0.8*uCell,
                        aPos.y*h*7.4,
                        (aCell.y-(uGrid.y-1.0)/2.0)*uCell + aPos.z*0.8*uCell);
      vWorld = world; vNorm = aNorm; vColor = ramp(h);
      gl_Position = uMVP*vec4(world,1.0);
    }`;
  const FRAG = `
    precision mediump float;
    varying vec3 vColor; varying vec3 vNorm; varying vec3 vWorld;
    uniform vec3 uCam;
    void main(){
      vec3 n = normalize(vNorm);
      vec3 light = vec3(0.46); /* ambient (v4.3: lifted exposure) */
      vec3 dirL = normalize(vec3(-6.0,14.0,8.0));
      light += vec3(1.18)*max(dot(n,dirL),0.0);
      vec3 toO = vec3(6.0,6.0,-6.0)-vWorld;
      light += vec3(1.0,0.478,0.102)*(2.6*max(dot(n,normalize(toO)),0.0)
               /(1.0+0.045*dot(toO,toO)));
      vec3 toB = vec3(-10.0,5.0,4.0)-vWorld;
      light += vec3(0.184,0.357,1.0)*(2.0*max(dot(n,normalize(toB)),0.0)
               /(1.0+0.045*dot(toB,toB)));
      vec3 col = vColor*light;
      float dist = length(uCam-vWorld);
      float fog = smoothstep(31.0,68.0,dist); /* v4.4: back ridge stays visible */
      col = mix(col, vec3(0.020,0.020,0.027), fog);
      gl_FragColor = vec4(col,1.0);
    }`;

  function cubeGeometry() {
    /* 24 verts, unit box x/z in [-.5,.5], y in [0,1] (grows from ground) */
    const faces = [
      [[-.5,1,-.5],[.5,1,-.5],[.5,1,.5],[-.5,1,.5],[0,1,0]],     /* top */
      [[-.5,0,.5],[.5,0,.5],[.5,1,.5],[-.5,1,.5],[0,0,1]],       /* front */
      [[.5,0,-.5],[-.5,0,-.5],[-.5,1,-.5],[.5,1,-.5],[0,0,-1]], /* back */
      [[.5,0,.5],[.5,0,-.5],[.5,1,-.5],[.5,1,.5],[1,0,0]],       /* right */
      [[-.5,0,-.5],[-.5,0,.5],[-.5,1,.5],[-.5,1,-.5],[-1,0,0]]  /* left */
    ];
    const pos = [], norm = [], idx = [];
    faces.forEach((f, fi) => {
      for (let i = 0; i < 4; i++) { pos.push(...f[i]); norm.push(...f[4]); }
      const b = fi * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    return { pos: new Float32Array(pos), norm: new Float32Array(norm),
             idx: new Uint16Array(idx) };
  }

  function mount(canvas, heroEl) {
    if (!canvas) return { destroy() {} };
    const coarse = matchMedia("(pointer: coarse)").matches;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let grid = gridFor(canvas.clientWidth || innerWidth, coarse);
    const stats = { mode: "pending", cols: grid.cols, rows: grid.rows,
      fpsCap: grid.fps, frames: 0, deltas: [], degraded: false, running: false };
    window.__fftTerrainStats = stats;

    let destroyed = false, raf = 0, started = false, visible = true;
    let elapsed = 0, lastStamp = 0, deadline = 0, slowStreak = 0;
    let targetX = 0, targetY = 0, smoothX = 0, smoothY = 0;
    let gl = null, prog = null, instExt = null, buffers = [], uni = {};
    let ctx2d = null, resizeObs = null, intersectObs = null;
    const budget = () => 1000 / grid.fps;

    function initGL() {
      /* Software rasterizers (SwiftShader/llvmpipe) render this scene at
         single-digit fps; the Canvas2D fallback holds the frame cap there,
         so probe on a throwaway canvas before claiming the real one. */
      try {
        const probe = document.createElement("canvas");
        const pgl = probe.getContext("webgl", { failIfMajorPerformanceCaveat: true });
        if (!pgl) return false;
        const dbg = pgl.getExtension("WEBGL_debug_renderer_info");
        const renderer = dbg ? String(pgl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "";
        const lose = pgl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
        if (/swiftshader|llvmpipe|softpipe|software/i.test(renderer)) return false;
      } catch (e) { return false; }
      try {
        gl = canvas.getContext("webgl", { antialias: false, alpha: true,
          powerPreference: "low-power", failIfMajorPerformanceCaveat: true }) ||
             canvas.getContext("experimental-webgl", { alpha: true });
      } catch (e) { gl = null; }
      if (!gl) return false;
      instExt = gl.getExtension("ANGLE_instanced_arrays");
      if (!instExt) { gl = null; return false; }
      const sh = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      try {
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link");
      } catch (e) { gl = null; return false; }
      gl.useProgram(prog);
      ["uTime", "uMVP", "uGrid", "uCell", "uCam"].forEach(n => { uni[n] = gl.getUniformLocation(prog, n); });
      buildBuffers();
      gl.enable(gl.DEPTH_TEST);
      stats.mode = "webgl";
      return true;
    }
    function buildBuffers() {
      buffers.forEach(b => gl.deleteBuffer(b)); buffers = [];
      const geo = cubeGeometry();
      const mk = (data, itemSize, name, divisor) => {
        const buf = gl.createBuffer(); buffers.push(buf);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, itemSize, gl.FLOAT, false, 0, 0);
        if (divisor) instExt.vertexAttribDivisorANGLE(loc, 1);
        return buf;
      };
      mk(geo.pos, 3, "aPos"); mk(geo.norm, 3, "aNorm");
      const cells = new Float32Array(grid.cols * grid.rows * 2);
      let i = 0;
      for (let z = 0; z < grid.rows; z++)
        for (let x = 0; x < grid.cols; x++) { cells[i++] = x; cells[i++] = z; }
      mk(cells, 2, "aCell", true);
      const ib = gl.createBuffer(); buffers.push(ib);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.idx, gl.STATIC_DRAW);
      stats.cols = grid.cols; stats.rows = grid.rows; stats.fpsCap = grid.fps;
    }
    function camera(t) {
      /* Autonomous slow flyover (visual truth): constant-velocity drift
         forward/sideways in a long loop; pointer parallax is kept
         extremely subtle (capture code had it, eye barely sees it). */
      smoothX = lerp(smoothX, targetX, 0.05);
      smoothY = lerp(smoothY, targetY, 0.05);
      const driftX = Math.sin(t * 0.045) * 5.5;
      const radius = 24 + Math.sin(t * 0.03 + 1.2) * 2.0;
      const az = driftX / radius + smoothX * 0.08;
      /* v4.4: lower eye + lower target pitches the field upward in
         frame; v4.3 still left the top headline lines on black. */
      return [Math.sin(az) * radius, 8.8 + Math.sin(t * 0.037) * 0.7 - smoothY * 1.0,
              Math.cos(az) * radius];
    }
    function renderGL(t) {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const eye = camera(t);
      const mvp = multiply(perspective(grid.fov, w / h, 0.1, 120),
                           lookAt(eye, [0, 1.1, 0], [0, 1, 0]));
      gl.uniform1f(uni.uTime, t);
      gl.uniformMatrix4fv(uni.uMVP, false, mvp);
      gl.uniform2f(uni.uGrid, grid.cols, grid.rows);
      gl.uniform1f(uni.uCell, grid.cell);
      gl.uniform3fv(uni.uCam, eye);
      instExt.drawElementsInstancedANGLE(gl.TRIANGLES, 30, gl.UNSIGNED_SHORT, 0,
                                         grid.cols * grid.rows);
    }
    /* Canvas2D fallback: same field, isometric columns back-to-front. */
    function render2D(t) {
      if (!ctx2d) ctx2d = canvas.getContext("2d");
      if (!ctx2d) return;
      const dpr = Math.min(devicePixelRatio || 1, grid.dprCap);
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const ctx = ctx2d;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      smoothX = lerp(smoothX, targetX, 0.05);
      smoothY = lerp(smoothY, targetY, 0.05);
      const cols = grid.cols, rows = grid.rows;
      const bw = w / cols * 1.06, bh = bw * 0.42;
      const baseY = h * (w < 860 ? 0.68 : 0.63), xOff = Math.sin(t * 0.045) * 30 - smoothX * 8; /* v4.4: ridge behind full headline */
      for (let z = rows - 1; z >= 0; z--) {
        for (let x = 0; x < cols; x++) {
          const rx = x / (cols - 1) * 59, rz = z / (rows - 1) * 31;
          const hv = heightAt(rx, rz, t);
          const c = colorRamp(hv);
          const px = x * bw + (z % 2) * bw * 0.5 - bw * 0.6 + xOff * (z / rows);
          const yBase = baseY - z * bh * 0.9 + smoothY * 14;
          const colH = Math.min(hv, 1.35) * h * (w < 860 ? 0.36 : 0.43);
          const yTop = yBase - colH, dx = bw * 0.4, dy = bh * 0.5;
          const fogK = Math.min(1, Math.max(0, (rows - z) / rows));
          const shade = (f) => { /* v4.4: lighter fog so back ridge reads */
            const r = Math.min(255, Math.round(255 * (c[0] * f * (1 - fogK * 0.22) + 0.02 * fogK * 0.22)));
            const g = Math.min(255, Math.round(255 * (c[1] * f * (1 - fogK * 0.22) + 0.02 * fogK * 0.22)));
            const b = Math.min(255, Math.round(255 * (c[2] * f * (1 - fogK * 0.22) + 0.027 * fogK * 0.22)));
            return `rgb(${r},${g},${b})`;
          };
          ctx.fillStyle = shade(0.74);
          ctx.beginPath(); ctx.moveTo(px + bw - 1, yTop);
          ctx.lineTo(px + bw - 1 + dx, yTop - dy);
          ctx.lineTo(px + bw - 1 + dx, yBase - dy);
          ctx.lineTo(px + bw - 1, yBase); ctx.closePath(); ctx.fill();
          ctx.fillStyle = shade(1.0); ctx.fillRect(px, yTop, bw - 1, colH);
          ctx.fillStyle = shade(1.28);
          ctx.beginPath(); ctx.moveTo(px, yTop); ctx.lineTo(px + dx, yTop - dy);
          ctx.lineTo(px + bw - 1 + dx, yTop - dy); ctx.lineTo(px + bw - 1, yTop);
          ctx.closePath(); ctx.fill();
        }
      }
    }
    function sizeCanvas() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      const next = gridFor(w, coarse);
      const dpr = Math.min(devicePixelRatio || 1, next.dprCap);
      const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
      const gridChanged = next.cols !== grid.cols || next.rows !== grid.rows;
      grid = next;
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw; canvas.height = bh; /* redrawn synchronously below: no blank frame */
      }
      if (gridChanged && gl) buildBuffers();
      stats.cols = grid.cols; stats.rows = grid.rows; stats.fpsCap = grid.fps;
      return true;
    }
    function draw(t) {
      if (!sizeCanvas()) return;
      if (gl) renderGL(t); else render2D(t);
    }
    function frame(now) {
      if (destroyed) return;
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) { lastStamp = 0; deadline = 0; return; }
      const p = pace(now, deadline, budget());
      if (p.wait > 0) return;
      deadline = p.deadline;
      if (lastStamp) {
        const dt = now - lastStamp;
        elapsed += dt / 1000;
        if (stats.deltas.length < 600) stats.deltas.push(Math.round(dt * 10) / 10);
      }
      const frameDt = lastStamp ? now - lastStamp : 0;
      lastStamp = now;
      draw(elapsed);
      stats.frames++; stats.running = true;
      /* Degrade on observed frame interval, not CPU draw-call time:
         GPU work is async, so timing draw() alone never sees a slow GPU. */
      if (stats.frames > 5 && frameDt > 100) { if (++slowStreak >= 3) degrade(); }
      else if (frameDt) slowStreak = 0;
    }
    function degrade() {
      stats.degraded = true; stats.running = false;
      cancelAnimationFrame(raf); raf = 0; /* last frame stays as a still */
    }
    function start() {
      if (started || destroyed) return;
      started = true;
      if (!gl && !ctx2d) { if (!initGL()) stats.mode = "canvas2d"; }
      sizeCanvas();
      draw(0);
      canvas.classList.add("on"); /* 1.2s CSS fade-in */
      if (reduced) { stats.mode += "-static"; return; }
      raf = requestAnimationFrame(frame);
    }
    const onPointer = e => {
      const r = (heroEl || canvas).getBoundingClientRect();
      if (!r.width || !r.height) return;
      targetX = Math.min(0.5, Math.max(-0.5, (e.clientX - r.left) / r.width - 0.5));
      targetY = Math.min(0.5, Math.max(-0.5, (e.clientY - r.top) / r.height - 0.5));
    };
    if (heroEl && !coarse) heroEl.addEventListener("pointermove", onPointer, { passive: true });
    if (typeof IntersectionObserver !== "undefined") {
      intersectObs = new IntersectionObserver(es => {
        visible = es[0].isIntersecting;
        if (visible) { lastStamp = 0; deadline = 0; }
      }, { threshold: 0.02 });
      intersectObs.observe(canvas);
    }
    if (typeof ResizeObserver !== "undefined") {
      resizeObs = new ResizeObserver(() => {
        if (started) draw(reduced ? 0 : elapsed);
      });
      resizeObs.observe(canvas);
    }
    /* Deferred start: text first, terrain melts in. */
    let deferTimer = 0;
    const kick = () => { cleanupKick(); start(); };
    const kickEvents = ["pointerdown", "touchstart", "scroll", "keydown"];
    function cleanupKick() {
      kickEvents.forEach(ev => removeEventListener(ev, kick));
      clearTimeout(deferTimer);
    }
    if (coarse || innerWidth < 860) {
      kickEvents.forEach(ev => addEventListener(ev, kick, { passive: true, once: true }));
      deferTimer = setTimeout(kick, 5000);
    } else if (typeof requestIdleCallback !== "undefined") {
      requestIdleCallback(kick, { timeout: 1500 });
      deferTimer = setTimeout(kick, 1600); /* start() is idempotent */
    } else deferTimer = setTimeout(kick, 400);

    return {
      stats,
      destroy() {
        destroyed = true; stats.running = false;
        cancelAnimationFrame(raf);
        cleanupKick();
        if (heroEl) heroEl.removeEventListener("pointermove", onPointer);
        if (resizeObs) resizeObs.disconnect();
        if (intersectObs) intersectObs.disconnect();
        if (gl) {
          buffers.forEach(b => gl.deleteBuffer(b));
          const ext = gl.getExtension("WEBGL_lose_context");
          if (ext) ext.loseContext();
          gl = null;
        }
      }
    };
  }

  return Object.assign({ mount }, pure);
});
