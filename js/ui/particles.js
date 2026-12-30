/* ============================================================================
 * particles.js -- animated tracer particles drawn on a transparent overlay canvas
 * ----------------------------------------------------------------------------
 * Each particle is a fluid parcel: every frame it is moved by the REAL velocity
 * field, dx/dt = V(x,y), using RK4 (several sub-steps when it is fast). So the
 * particles speed up where the flow speeds up (over the top of a cylinder, near a
 * sink) and slow down near stagnation points. Nothing here is decoration.
 *
 * Units: the physics has no length or time unit, so we pick a DISPLAY time scale: a
 * particle moving at the reference speed Vref (the freestream speed, or the median
 * speed in view if there is none) crosses one view width in about 5 seconds when the
 * speed control is at x1.
 *
 * A particle is re-spawned at a random place in the view when it
 *   leaves the view, enters a closed body, comes within a few pixels of a source/
 *   sink/vortex/doublet centre, reaches an invalid (NaN) point, or gets old.
 * Because incompressible flow keeps a uniform tracer density uniform, uniform random
 * re-spawning keeps the picture evenly filled.
 * Trails are the last K positions, stored in WORLD coordinates and re-projected every
 * frame, so panning and zooming never smear them.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, UI = (Aero.UI = Aero.UI || {});
  const K = 14;                                              // trail length in frames

  class Particles {
    /** @param flowView a UI.FlowView (gives velocity(), vp, store, cache.bodies, cache.Vref, opt) */
    constructor(canvas, flowView) {
      this.canvas = canvas; this.fv = flowView;
      this.opt = { playing: true, speed: 1, density: 2, colorBySpeed: true };
      this.n = 0; this.x = new Float64Array(0); this.y = new Float64Array(0); this.age = new Float64Array(0); this.life = new Float64Array(0);
      this.hist = new Float32Array(0); this.head = 0; this.last = 0; this.raf = 0; this.rng = Math.random; this.fps = 0;
      this._tick = this._tick.bind(this);
    }

    resize() {
      const vp = this.fv.vp;
      this.canvas.width = Math.round(vp.W * vp.dpr); this.canvas.height = Math.round(vp.H * vp.dpr);
      this.canvas.getContext('2d').setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
      this.setCount();
    }
    wantedCount() { const vp = this.fv.vp; return this.fv.hasFlow() ? Math.min(4000, Math.max(60, Math.round(this.opt.density * vp.W * vp.H / 10000))) : 0; }
    setCount() {
      const n = this.wantedCount();
      if (n === this.n) return;
      const x = new Float64Array(n), y = new Float64Array(n), age = new Float64Array(n), life = new Float64Array(n), hist = new Float32Array(n * K * 2);
      const keep = Math.min(n, this.n);
      const sp = new Float32Array(n).fill(1); sp.set(this._sp ? this._sp.subarray(0, keep) : []);
      x.set(this.x.subarray(0, keep)); y.set(this.y.subarray(0, keep)); age.set(this.age.subarray(0, keep)); life.set(this.life.subarray(0, keep));
      hist.set(this.hist.subarray(0, keep * K * 2));
      this.x = x; this.y = y; this.age = age; this.life = life; this.hist = hist; this._sp = sp;
      const old = this.n; this.n = n;
      for (let i = old; i < n; i++) this._spawn(i, true);
    }

    // ---- state helpers --------------------------------------------------------------------------------------
    _blocked(x, y) {
      return this.fv.isBlocked(x, y);
    }
    _nearSing(x, y, r) {
      for (const q of this.fv.singularities()) if (Math.hypot(q.x - x, q.y - y) < r) return true;
      return false;
    }
    _spawn(i, randomAge) {
      const vp = this.fv.vp, b = vp.bounds(), rS = 6 / vp.scale;
      let x = 0, y = 0;
      for (let t = 0; t < 12; t++) {
        x = b.xmin + this.rng() * (b.xmax - b.xmin); y = b.ymin + this.rng() * (b.ymax - b.ymin);
        if (!this._blocked(x, y) && !this._nearSing(x, y, 2 * rS)) break;
      }
      this.x[i] = x; this.y[i] = y;
      this.life[i] = 4 + 5 * this.rng();                        // in nominal seconds (see update())
      this.age[i] = randomAge ? this.rng() * this.life[i] : 0;
      const h = this.hist, o = i * K * 2;
      for (let j = 0; j < K; j++) { h[o + 2 * j] = x; h[o + 2 * j + 1] = y; }
    }
    respawnAll() { for (let i = 0; i < this.n; i++) this._spawn(i, true); }

    // ---- physics step (pure function of the flow; exposed for tests) ---------------------------------------
    /**
     * Advance one particle by world time dt with RK4, in sub-steps so that no sub-step moves it more than
     * maxPx pixels. Returns false if the particle should be re-spawned (invalid point or flew too far).
     */
    static advance(vel, p, dt, scale, maxPx) {
      let x = p.x, y = p.y;
      const w0 = vel(x, y);
      if (!(w0.u === w0.u && w0.v === w0.v)) return false;
      const sp = Math.hypot(w0.u, w0.v), nsub = Math.min(8, Math.max(1, Math.ceil((sp * Math.abs(dt) * scale) / maxPx))), h = dt / nsub;
      for (let s = 0; s < nsub; s++) {
        const k1 = vel(x, y), k2 = vel(x + 0.5 * h * k1.u, y + 0.5 * h * k1.v), k3 = vel(x + 0.5 * h * k2.u, y + 0.5 * h * k2.v), k4 = vel(x + h * k3.u, y + h * k3.v);
        const dx = (h / 6) * (k1.u + 2 * k2.u + 2 * k3.u + k4.u), dy = (h / 6) * (k1.v + 2 * k2.v + 2 * k3.v + k4.v);
        if (!(dx === dx && dy === dy)) return false;
        x += dx; y += dy;
      }
      if (Math.hypot(x - p.x, y - p.y) * scale > 60) return false;          // shot past a singularity
      p.x = x; p.y = y; p.speed = sp;
      return true;
    }

    update(frameDt) {
      const fv = this.fv, vp = fv.vp, vel = fv.velocity(), Vref = fv.cache.Vref || 1;
      const nominal = frameDt * this.opt.speed;                  // nominal seconds elapsed
      const dtWorld = nominal * (0.2 * (vp.W / vp.scale)) / Vref; // a Vref particle crosses 0.2 view widths per nominal second
      const b = vp.bounds(), pad = 20 / vp.scale, rS = 6 / vp.scale, p = { x: 0, y: 0, speed: 0 };
      this.head = (this.head + 1) % K;
      for (let i = 0; i < this.n; i++) {
        p.x = this.x[i]; p.y = this.y[i];
        const ok = Particles.advance(vel, p, dtWorld, vp.scale, 4);
        this.age[i] += nominal;
        if (!ok || this.age[i] > this.life[i] || p.x < b.xmin - pad || p.x > b.xmax + pad || p.y < b.ymin - pad || p.y > b.ymax + pad || this._blocked(p.x, p.y) || this._nearSing(p.x, p.y, rS)) { this._spawn(i, false); continue; }
        this.x[i] = p.x; this.y[i] = p.y;
        const o = (i * K + this.head) * 2; this.hist[o] = p.x; this.hist[o + 1] = p.y;
        this._sp[i] = p.speed / Vref;
      }
    }

    // ---- drawing --------------------------------------------------------------------------------------------
    draw() {
      const vp = this.fv.vp, ctx = this.canvas.getContext('2d');
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0); ctx.clearRect(0, 0, vp.W, vp.H);
      ctx.lineCap = 'round'; ctx.lineWidth = 1.8;
      const bands = [[0, 5, 0.22], [5, 10, 0.5], [10, K - 1, 0.95]];   // [from, to (segments), alpha]: older part of the trail is fainter
      for (let i = 0; i < this.n; i++) {
        const s = this._sp[i], col = this.opt.colorBySpeed ? Particles.speedColor(s) : '27,58,102';
        for (const [a, bnd, al] of bands) {
          ctx.beginPath(); let started = false;
          for (let j = a; j <= bnd; j++) {
            const o = (i * K + ((this.head - (K - 1) + j + 2 * K) % K)) * 2, X = vp.px(this.hist[o]), Y = vp.py(this.hist[o + 1]);
            if (!started) { ctx.moveTo(X, Y); started = true; } else ctx.lineTo(X, Y);
          }
          ctx.strokeStyle = `rgba(${col},${al})`; ctx.stroke();
        }
      }
    }
    /** blue (slow) -> red (fast): s = |V| / Vref, saturating at 2 */
    static speedColor(s) {
      const t = Math.max(0, Math.min(1, s / 2)), h = 225 - 225 * t;
      // hsl(h, 85%, 42%) -> rgb
      const a = 0.85 * Math.min(0.42, 1 - 0.42), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (0.42 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
      return `${f(0)},${f(8)},${f(4)}`;
    }

    // ---- loop -----------------------------------------------------------------------------------------------
    start() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(this._tick); } }
    stop() { if (this.raf) cancelAnimationFrame(this.raf); this.raf = 0; }
    _tick(now) {
      this.raf = requestAnimationFrame(this._tick);
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      if (dt > 0) this.fps = 0.9 * this.fps + 0.1 / dt;
      if (this.opt.playing && this.n) this.update(dt);
      this.draw();
    }
    setPlaying(on) { this.opt.playing = on; }
  }
  UI.Particles = Particles;
})(typeof globalThis !== 'undefined' ? globalThis : window);
