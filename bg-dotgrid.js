/* =====================================================================
   Interactive dot-grid background (vanilla JS port of the DotGrid
   React component). WebGL2, sits behind the UI, never captures clicks,
   sleeps when idle, and can be paused. Falls back silently if WebGL2
   is not available (old lab PCs).
   Usage:  const bg = DotGridBG.create(canvas, {...settings});
           bg.set({baseColor:'#..'});  bg.pause(true/false);
   ===================================================================== */
window.DotGridBG = (function () {
  const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aMotion;
layout(location = 2) in vec2 aState;
uniform vec2 uResolution; uniform float uSize; uniform float uSwell; uniform float uStretch; uniform float uGlow;
out vec2 vLocal; out vec2 vPoint; out float vLength; out float vRadius; out float vEnergy;
void main() {
  float energy = aState.x;
  float radius = 0.5 * uSize * aState.y * (1.0 + uSwell * energy);
  float speed = length(aMotion.zw);
  float angle = speed > 0.001 ? atan(aMotion.w, aMotion.z) : 0.0;
  float axis = floor(angle / 1.5707963 + 0.5) * 1.5707963;
  angle = axis + (angle - axis) * smoothstep(8.0, 70.0, speed);
  vec2 dir = vec2(cos(angle), sin(angle));
  float halfLength = min(uSize * 2.0, speed * uStretch * 0.02);
  float pad = radius * (1.0 + uGlow * energy * 2.5) + 2.0;
  vec2 local = aCorner * vec2(halfLength + pad, pad);
  vec2 point = aMotion.xy + dir * local.x + vec2(-dir.y, dir.x) * local.y;
  vLocal = local; vPoint = point; vLength = halfLength; vRadius = radius; vEnergy = energy;
  vec2 clip = point / uResolution * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;
  const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vLocal; in vec2 vPoint; in float vLength; in float vRadius; in float vEnergy;
uniform vec2 uResolution; uniform vec3 uBase; uniform vec3 uActive; uniform float uGlow; uniform float uOpacity; uniform float uFade; uniform int uShape;
uniform vec3 uCycle[6]; uniform int uCycleN; uniform float uTime; uniform float uCycleSec;
out vec4 outColor;
float smootherstep01(float t) { t = clamp(t, 0.0, 1.0); return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }
void main() {
  float d;
  if (uShape == 1) {
    float corner = vRadius * 0.3;
    vec2 q = abs(vLocal) - vec2(vLength + vRadius, vRadius) + corner;
    d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner;
  } else {
    d = length(vec2(max(abs(vLocal.x) - vLength, 0.0), vLocal.y)) - vRadius;
  }
  float aa = max(fwidth(d), 0.0001);
  float body = clamp(0.5 - d / aa, 0.0, 1.0);
  float halo = uGlow * vEnergy * 0.5 * exp(-max(d, 0.0) / max(vRadius * 1.3, 0.6));
  float alpha = body + (1.0 - body) * halo;
  vec3 activeCol = uActive;
  if (uCycleN > 1) {                       // colour cycle: shifts over time and drifts across the grid
    float ph = uTime / uCycleSec + (vPoint.x + vPoint.y) / 700.0;
    float fl = floor(ph);
    int i = int(mod(fl, float(uCycleN)));
    int j = int(mod(fl + 1.0, float(uCycleN)));
    activeCol = mix(uCycle[i], uCycle[j], smoothstep(0.0, 1.0, ph - fl));
  }
  vec3 color = mix(uBase, activeCol, clamp(vEnergy * 1.2, 0.0, 1.0));
  float fade = 1.0;
  if (uFade > 0.0) {
    vec2 edge = min(vPoint, uResolution - vPoint) / (uFade * 0.4 * min(uResolution.x, uResolution.y));
    fade = smootherstep01(edge.x) * smootherstep01(edge.y);
  }
  alpha *= uOpacity * fade;
  outColor = vec4(color * alpha, alpha);
}`;

  const toRgb = c => {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c).trim());
    if (!m) return [1, 1, 1];
    const hex = m[1].length === 3 ? m[1].replace(/./g, d => d + d) : m[1];
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  };
  const smootherstep = t => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (x * 6 - 15) + 10); };
  const backOut = t => { const s = 1.9, x = t - 1; return 1 + x * x * ((s + 1) * x + s); };
  const compile = (gl, type, src) => { const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); return sh; };

  const DEFAULTS = {
    dotSize: 5, gap: 18, baseColor: '#3a3446', activeColor: '#ffffff', proximity: 140, strength: 1, bounce: 0.6,
    tension: 0.4, returnDuration: 0.8, shockRadius: 320, shockStrength: 5, swell: 0.8, stretch: 0.5, glow: 0.5,
    shape: 'circle', fade: 0, opacity: 1, intro: true, mouseInteraction: true, clickShock: true, paused: false, dpr: undefined,
    colorCycle: false, cycleColors: [], cycleSeconds: 2,   // active colour cycles through cycleColors (max 6)
    ignore: ''          // CSS selector: pointer over these elements (e.g. '.card') does not disturb the dots
  };

  function create(canvas, opts) {
    const S = Object.assign({}, DEFAULTS, opts || {});
    const noop = {set() {}, pause() {}, ok: false};
    const gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false});
    if (!gl) return noop;
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return noop;

    const U = {};
    ['uResolution', 'uSize', 'uSwell', 'uStretch', 'uGlow', 'uBase', 'uActive', 'uOpacity', 'uFade', 'uShape', 'uCycle', 'uCycleN', 'uTime', 'uCycleSec'].forEach(n => U[n] = gl.getUniformLocation(program, n));

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const cornerBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const instanceBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    const reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const view = {width: 0, height: 0, ratio: 1};
    const grid = {count: 0, cols: 1, rows: 1, cell: 1, centerX: 0, centerY: 0, reach: 1};
    let rest = new Float32Array(0), offset = rest, velocity = rest, force = rest, next = rest, wave = rest, energy = rest, instances = rest;
    const pointer = {x: 0, y: 0, vx: 0, vy: 0, time: 0, inside: false, presence: 0};
    const shocks = [];
    let introStart = S.intro && !reduced ? -1 : null;
    let raf = 0, last = 0;

    function rebuild() {
      const size = S.dotSize, spacing = S.gap, cell = Math.max(2, size + spacing);
      const cols = Math.max(1, Math.floor((view.width + spacing) / cell));
      const rows = Math.max(1, Math.floor((view.height + spacing) / cell));
      const startX = (view.width - (cols * cell - spacing)) / 2 + size / 2;
      const startY = (view.height - (rows * cell - spacing)) / 2 + size / 2;
      const count = cols * rows;
      rest = new Float32Array(count * 2); offset = new Float32Array(count * 2); velocity = new Float32Array(count * 2);
      force = new Float32Array(count * 2); next = new Float32Array(count * 2); wave = new Float32Array(count * 4);
      energy = new Float32Array(count); instances = new Float32Array(count * 6);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const i = (r * cols + c) * 2; rest[i] = startX + c * cell; rest[i + 1] = startY + r * cell; }
      Object.assign(grid, {count, cols, rows, cell, centerX: view.width / 2, centerY: view.height / 2, reach: Math.hypot(view.width, view.height) / 2});
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, instances.byteLength, gl.DYNAMIC_DRAW);
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(S.dpr != null ? S.dpr : (window.devicePixelRatio || 1), 2);
      const width = Math.max(1, Math.round(rect.width)), height = Math.max(1, Math.round(rect.height));
      Object.assign(view, {width, height, ratio});
      canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio);
      rebuild(); render(performance.now());
    }

    function step(dt, now) {
      const motion = reduced ? 0 : 1;
      const zeta = 1 - 0.85 * Math.min(1, Math.max(0, S.bounce));
      const omega = 4 / (zeta * Math.max(0.2, S.returnDuration));
      const stiffness = omega * omega, damping = 2 * zeta * omega;
      const radius = Math.max(1, S.proximity);
      const speed = Math.hypot(pointer.vx, pointer.vy);
      const drive = S.mouseInteraction && pointer.inside ? 6500 * Math.tanh(speed / 900) * S.strength * motion : 0;
      const dirX = speed > 0.001 ? pointer.vx / speed : 0, dirY = speed > 0.001 ? pointer.vy / speed : 0;
      const width = grid.cell * 1.4, travel = 650;
      const active = shocks.map(sh => {
        const front = ((now - sh.start) / 1000) * travel;
        const power = smootherstep(1 - front / Math.max(1, S.shockRadius));
        return Object.assign({}, sh, {front, amplitude: power * S.shockStrength * grid.cell * 0.24 * motion});
      });
      const coupling = (Math.max(0, S.tension) * 900) ** 2 / (grid.cell * grid.cell);
      const viscosity = Math.sqrt(coupling) * 0.06;
      const limit = Math.sqrt(stiffness + 8 * coupling) + damping + 8 * viscosity;
      const steps = Math.min(24, Math.max(1, Math.ceil(dt / Math.min(1 / 120, 1.2 / limit))));
      const h = dt / steps;
      for (let i = 0; i < grid.count; i++) {
        const idx = i * 2, rx = rest[idx], ry = rest[idx + 1];
        let ax = 0, ay = 0;
        if (drive > 0) {
          const ex = rx + offset[idx] - pointer.x, ey = ry + offset[idx + 1] - pointer.y, dist = Math.hypot(ex, ey);
          if (dist < radius) {
            const w = smootherstep(1 - dist / radius) * drive;
            const nx = dist > 0.001 ? ex / dist : 0, ny = dist > 0.001 ? ey / dist : 0;
            ax += w * (dirX + nx * 0.6); ay += w * (dirY + ny * 0.6);
          }
        }
        let wx = 0, wy = 0, wvx = 0, wvy = 0;
        for (const sh of active) {
          if (sh.amplitude <= 0) continue;
          const ex = rx - sh.x, ey = ry - sh.y, dist = Math.hypot(ex, ey), u = (dist - sh.front) / width;
          if (Math.abs(u) < 3 && dist > 0.001) {
            const nx = ex / dist, ny = ey / dist, profile = Math.exp(-u * u), push = sh.amplitude * profile;
            const rate = ((sh.amplitude * 2 * u * profile) / width) * travel;
            wx += nx * push; wy += ny * push; wvx += nx * rate; wvy += ny * rate;
            ax += nx * push * stiffness * 0.35; ay += ny * push * stiffness * 0.35;
          }
        }
        force[idx] = ax; force[idx + 1] = ay;
        const t = i * 4; wave[t] = wx; wave[t + 1] = wy; wave[t + 2] = wvx; wave[t + 3] = wvy;
      }
      const {cols, rows} = grid, stride = cols * 2;
      for (let n = 0; n < steps; n++) {
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const idx = (r * cols + c) * 2;
          let ax = force[idx] - stiffness * offset[idx] - damping * velocity[idx];
          let ay = force[idx + 1] - stiffness * offset[idx + 1] - damping * velocity[idx + 1];
          if (coupling > 0) {
            let lx = -4 * offset[idx], ly = -4 * offset[idx + 1], mx = -4 * velocity[idx], my = -4 * velocity[idx + 1];
            if (c > 0) { lx += offset[idx - 2]; ly += offset[idx - 1]; mx += velocity[idx - 2]; my += velocity[idx - 1]; }
            if (c < cols - 1) { lx += offset[idx + 2]; ly += offset[idx + 3]; mx += velocity[idx + 2]; my += velocity[idx + 3]; }
            if (r > 0) { lx += offset[idx - stride]; ly += offset[idx - stride + 1]; mx += velocity[idx - stride]; my += velocity[idx - stride + 1]; }
            if (r < rows - 1) { lx += offset[idx + stride]; ly += offset[idx + stride + 1]; mx += velocity[idx + stride]; my += velocity[idx + stride + 1]; }
            ax += coupling * lx + viscosity * mx; ay += coupling * ly + viscosity * my;
          }
          next[idx] = velocity[idx] + ax * h; next[idx + 1] = velocity[idx + 1] + ay * h;
        }
        for (let i = 0; i < offset.length; i++) { velocity[i] = next[i]; offset[i] += velocity[i] * h; }
      }
      for (let i = 0; i < grid.count; i++) {
        const idx = i * 2, t = i * 4;
        energy[i] = Math.min(1,
          (Math.hypot(velocity[idx] + wave[t + 2], velocity[idx + 1] + wave[t + 3]) / 380) * 0.85 +
          (Math.hypot(offset[idx] + wave[t], offset[idx + 1] + wave[t + 1]) / (grid.cell * 2.2)) * 0.35);
      }
      for (let i = shocks.length - 1; i >= 0; i--) if (active[i].front > S.shockRadius + width * 3) shocks.splice(i, 1);
      const decay = 1 - Math.exp(-dt / 0.08);
      pointer.vx -= pointer.vx * decay; pointer.vy -= pointer.vy * decay;
      const pt = S.mouseInteraction && pointer.inside ? 1 : 0;
      pointer.presence += (pt - pointer.presence) * (1 - Math.exp(-dt / 0.2));
    }

    function render(now) {
      const radius = Math.max(1, S.proximity);
      const introAge = introStart === null ? Infinity : introStart < 0 ? 0 : (now - introStart) / 1000;
      const introFront = introAge * grid.reach * 1.25, introBand = grid.cell * 4;
      for (let i = 0; i < grid.count; i++) {
        const idx = i * 2, src = i * 4;
        const x = rest[idx] + offset[idx] + wave[src], y = rest[idx + 1] + offset[idx + 1] + wave[src + 1];
        let glowing = energy[i];
        if (pointer.presence > 0.001) {
          const dist = Math.hypot(x - pointer.x, y - pointer.y);
          if (dist < radius) glowing = Math.max(glowing, smootherstep(1 - dist / radius) * 0.4 * pointer.presence);
        }
        let scale = 1;
        if (introStart !== null) {
          const dist = Math.hypot(rest[idx] - grid.centerX, rest[idx + 1] - grid.centerY);
          const appear = Math.min(1, Math.max(0, (introFront - dist) / introBand));
          scale = appear >= 1 ? 1 : Math.max(0, backOut(appear));
          glowing = Math.max(glowing, Math.sin(appear * Math.PI) * 0.6);
        }
        const t = i * 6;
        instances[t] = x; instances[t + 1] = y;
        instances[t + 2] = velocity[idx] + wave[src + 2]; instances[t + 3] = velocity[idx + 1] + wave[src + 3];
        instances[t + 4] = glowing; instances[t + 5] = scale;
      }
      const base = toRgb(S.baseColor), accent = toRgb(S.activeColor);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(program);
      gl.uniform2f(U.uResolution, view.width, view.height);
      gl.uniform1f(U.uSize, Math.max(0.5, S.dotSize));
      gl.uniform1f(U.uSwell, reduced ? 0 : Math.max(0, S.swell));
      gl.uniform1f(U.uStretch, reduced ? 0 : Math.max(0, S.stretch));
      gl.uniform1f(U.uGlow, Math.max(0, S.glow));
      gl.uniform3f(U.uBase, base[0], base[1], base[2]);
      gl.uniform3f(U.uActive, accent[0], accent[1], accent[2]);
      gl.uniform1f(U.uOpacity, Math.min(1, Math.max(0, S.opacity)));
      gl.uniform1f(U.uFade, Math.min(1, Math.max(0, S.fade)));
      gl.uniform1i(U.uShape, S.shape === 'square' ? 1 : 0);
      const cyc = S.colorCycle && Array.isArray(S.cycleColors) ? S.cycleColors.slice(0, 6) : [];
      const cbuf = new Float32Array(18); cyc.forEach((c, i) => cbuf.set(toRgb(c), i * 3));
      gl.uniform3fv(U.uCycle, cbuf); gl.uniform1i(U.uCycleN, cyc.length > 1 ? cyc.length : 0);
      gl.uniform1f(U.uTime, (now % 3600000) / 1000); gl.uniform1f(U.uCycleSec, Math.max(0.2, S.cycleSeconds || 2));
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, grid.count);
      gl.bindVertexArray(null);
    }

    function settled(now) {
      if (shocks.length) return false;
      if (introStart !== null) { if (introStart < 0 || (now - introStart) / 1000 < 1.6) return false; introStart = null; }
      if (Math.abs(pointer.vx) + Math.abs(pointer.vy) > 1) return false;
      const pt = S.mouseInteraction && pointer.inside ? 1 : 0;
      if (Math.abs(pt - pointer.presence) > 0.002) return false;
      for (let i = 0; i < offset.length; i++) if (Math.abs(offset[i]) > 0.02 || Math.abs(velocity[i]) > 0.5) return false;
      return true;
    }

    function frame(now) {
      raf = 0;
      if (S.paused || document.hidden) return;
      if (introStart !== null && introStart < 0) introStart = now;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      step(dt, now); render(now);
      if (!settled(now)) raf = requestAnimationFrame(frame);   // sleeps when nothing moves
    }
    function wake() { if (raf || S.paused || document.hidden) return; last = performance.now(); raf = requestAnimationFrame(frame); }

    const locate = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const blocked = e => !!(S.ignore && e.target && e.target.closest && e.target.closest(S.ignore));
    function onMove(e) {
      if (!S.mouseInteraction || S.paused) return;
      const [x, y] = locate(e);
      const inside = x >= 0 && y >= 0 && x <= view.width && y <= view.height && !blocked(e);
      const time = e.timeStamp || performance.now();
      if (inside && pointer.inside && pointer.time) {
        const el = Math.max(4, time - pointer.time) / 1000;
        pointer.vx += ((x - pointer.x) / el - pointer.vx) * 0.6;
        pointer.vy += ((y - pointer.y) / el - pointer.vy) * 0.6;
      } else { pointer.vx = 0; pointer.vy = 0; }
      pointer.x = x; pointer.y = y; pointer.time = time;
      if (inside !== pointer.inside || inside) { pointer.inside = inside; wake(); }
    }
    function onLeave() { pointer.inside = false; pointer.time = 0; wake(); }
    function onDown(e) {
      if (!S.clickShock || reduced || S.paused || blocked(e)) return;
      const [x, y] = locate(e);
      if (x < 0 || y < 0 || x > view.width || y > view.height) return;
      shocks.push({x, y, start: performance.now()});
      if (shocks.length > 6) shocks.shift();
      wake();
    }
    window.addEventListener('pointermove', onMove, {passive: true});
    window.addEventListener('pointerdown', onDown, {passive: true});
    window.addEventListener('pointerout', e => { if (!e.relatedTarget) onLeave(); });
    window.addEventListener('blur', onLeave);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); });
    new ResizeObserver(() => { resize(); wake(); }).observe(canvas);

    resize(); wake();
    return {
      ok: true,
      set(o) {
        const rb = ('dotSize' in o && o.dotSize !== S.dotSize) || ('gap' in o && o.gap !== S.gap);
        Object.assign(S, o);
        if (rb) rebuild();
        render(performance.now()); wake();
      },
      pause(p) {
        S.paused = !!p;
        if (p) { cancelAnimationFrame(raf); raf = 0; pointer.inside = false; pointer.presence = 0; }
        else { render(performance.now()); wake(); }
      }
    };
  }
  return {create};
})();
