/* ============================================================================
 * airfoilview.js -- the "Airfoils" tab: a panel-method solution drawn with the same
 *                   streamlines + animated particles as the Build-a-flow tab.
 * ----------------------------------------------------------------------------
 * AirfoilView is a FlowView whose velocity field comes from Aero.Airfoils.analyze()
 * instead of from a list of elementary flows. It re-uses the viewport, the even
 * streamline seeder (UI.evenStreamlines) and the particle system unchanged; only
 * the five small hooks below differ (velocity, hasFlow, singularities, isBlocked,
 * compute/draw).
 *
 * The airfoil stays FIXED: chord on the x axis, leading edge at the origin, trailing
 * edge at (1, 0). The angle of attack alpha tilts the FREESTREAM, exactly as in the
 * panel solver (Anderson Ch. 4: the freestream makes angle alpha with the chord).
 *
 * IMPORTANT numerical rule: the panel velocity() is unreliable within ~1e-5 chord of a
 * panel junction, and a streamline that starts ON the surface would be meaningless
 * anyway. So everything that follows the flow (streamlines, particles) is kept at least
 * SURFACE_GAP (a few thousandths of a chord, ~1-2 pixels) away from the surface.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, UI = Aero.UI;
  const SURFACE_GAP = 0.004;                       // chords; streamlines/particles stop this far from the surface

  /** thin-airfoil-theory lift coefficient cl = 2 pi (alpha - alpha_L0) for a preset id (Anderson Ch. 4). */
  function thinAirfoilCl(id, alpha, custom) {
    if (custom) return 2 * Math.PI * (alpha - Aero.Airfoils.thinAirfoilAlphaL0({ m: custom.m, p: custom.p, t: custom.t }));
    const code = id.startsWith('naca') ? id.slice(4) : id === 'flatplate' ? '0002' : null;
    const aL0 = code ? Aero.Airfoils.thinAirfoilAlphaL0(code) : 0;        // Joukowski (symmetric): alpha_L0 = 0
    return 2 * Math.PI * (alpha - aL0);
  }

  /** thin-airfoil-theory quarter-chord moment coefficient (Anderson Eq. 4.64); 0 for symmetric sections. */
  function thinAirfoilCm(id, custom) {
    if (custom) return Aero.Airfoils.thinAirfoilCmC4({ m: custom.m, p: custom.p });
    const code = id.startsWith('naca') ? id.slice(4) : id === 'flatplate' ? '0002' : null;
    return code ? Aero.Airfoils.thinAirfoilCmC4(code) : 0;
  }

  /** Diverging Cp colour scale: suction (Cp <= -1.5) deep blue, Cp = 0 white, stagnation (Cp = 1) red. Returns [r,g,b]. */
  function cpRGB(cp) {
    const t = cp < 0 ? Math.min(1, -cp / 1.5) : Math.min(1, cp);           // 0..1 distance from white
    return cp < 0 ? [Math.round(255 - 205 * t), Math.round(255 - 150 * t), Math.round(255 - 20 * t)] : [255, Math.round(255 - 215 * t), Math.round(255 - 215 * t)];
  }

  class AirfoilView extends UI.FlowView {
    constructor(canvas, opt = {}) {
      super(canvas, { items: [], onChange() {} }, opt);        // FlowView wants a store; this view has no elements to edit
      this.id = 'naca2412'; this.alphaDeg = 4; this.frame = 'body'; this.custom = { m: 0.02, p: 0.4, t: 0.12 }; this.res = null; this.seg = null;
      this.opt.hideInterior = true; this.opt.cpSurface = true; this.opt.heat = false;
    }

    // ------------------------------------------------------------------ the flow
    /** Solve (fast, ~ms) and cache the result. Throws nothing: problems are reported in this.error. */
    solve() {
      try {
        this.error = null;
        const isCustom = this.id === 'naca4-custom';
        const r = Aero.Airfoils.analyze({ airfoil: isCustom ? Aero.Airfoils.naca4(this.custom, Aero.Airfoils.DEFAULT_N) : this.id, alpha: (this.alphaDeg * Math.PI) / 180, V: 1 });
        r.thinCl = thinAirfoilCl(this.id, r.alpha, isCustom ? this.custom : null);
        r.thinCm = thinAirfoilCm(this.id, isCustom ? this.custom : null);
        if (r.geom.exact) {                                   // Joukowski: the closed-form solution (Anderson Ch. 4, conformal mapping)
          const ex = r.geom.exact(r.alpha); r.exactCl = ex.cl; r.exactCp = Array.from({ length: r.geom.N }, (_, i) => ex.CpAt(i));
        }
        this.res = r;
        const g = r.geom, ys = Array.from(g.y);
        this.box = { xmin: Math.min(...g.x) - SURFACE_GAP, xmax: Math.max(...g.x) + SURFACE_GAP, ymin: Math.min(...ys) - SURFACE_GAP, ymax: Math.max(...ys) + SURFACE_GAP };
      } catch (e) { this.error = String(e && e.message || e); this.res = null; }
    }
    set(id, alphaDeg, extra = {}) {
      if (id !== undefined) this.id = id;
      if (alphaDeg !== undefined) this.alphaDeg = alphaDeg;
      if (extra.custom) this.custom = Object.assign({}, this.custom, extra.custom);
      if (extra.frame) this.frame = extra.frame;
      this.solve(); this.draw(); this.scheduleCompute(60);
      if (this.anim) { this.anim.setCount(); if (extra.frame) this.anim.respawnAll(); }
    }

    // ---- reference frames -------------------------------------------------------------------------------
    // 'body': airfoil fixed, freestream tilted by alpha (how the panel method is solved).
    // 'wind': freestream horizontal, airfoil rotated nose-up by alpha about its quarter-chord point.
    // The solution is ALWAYS computed in the body frame; the wind frame only rotates coordinates and velocity vectors
    // (a rotation of the whole picture does not change speeds, Cp or cl).
    _rot() { const a = this.frame === 'wind' ? -this.res.alpha : 0; return { c: Math.cos(a), s: Math.sin(a) }; }
    /** body-frame point -> displayed point */
    toWind(x, y) { if (this.frame !== 'wind') return [x, y]; const { c, s } = this._rot(), dx = x - 0.25; return [0.25 + c * dx - s * y, s * dx + c * y]; }
    /** displayed point -> body-frame point */
    toBody(X, Y) { if (this.frame !== 'wind') return [X, Y]; const { c, s } = this._rot(), dx = X - 0.25; return [0.25 + c * dx + s * Y, -s * dx + c * Y]; }
    hasFlow() { return !!this.res; }
    singularities() { return []; }
    velocity() {
      const r = this.res;
      if (this.frame !== 'wind') return (x, y) => r.velocity(x, y);
      const { c, s } = this._rot();
      return (X, Y) => { const [x, y] = this.toBody(X, Y), w = r.velocity(x, y); return { u: c * w.u - s * w.v, v: s * w.u + c * w.v }; };
    }

    /** Inside the airfoil, or closer than SURFACE_GAP to its surface? */
    isBlocked(X, Y) {
      const r = this.res; if (!r) return false;
      const [x, y] = this.toBody(X, Y);
      const b = this.box; if (x < b.xmin || x > b.xmax || y < b.ymin || y > b.ymax) return false;     // cheap reject: most points are far away
      if (r.contains(x, y)) return true;
      const g = r.geom, m2 = SURFACE_GAP * SURFACE_GAP;
      for (let j = 0; j < g.N; j++) {                  // distance from (x, y) to panel j
        const ax = g.x[j], ay = g.y[j], dx = g.x[j + 1] - ax, dy = g.y[j + 1] - ay;
        let t = ((x - ax) * dx + (y - ay) * dy) / (g.s[j] * g.s[j]); t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = ax + t * dx - x, ey = ay + t * dy - y;
        if (ex * ex + ey * ey < m2) return true;
      }
      return false;
    }

    // ------------------------------------------------------------------ expensive part
    compute() {
      const t0 = performance.now(), c = { lines: [], bodies: [], branches: [], stag: [], ms: 0, error: this.error, Vref: 1 };
      if (this.res) {
        try {
          const vel = this.velocity(), b = this.vp.bounds();
          if (this.opt.showLines) c.lines = UI.evenStreamlines(vel, b, { dsep: this.opt.spacingPx / this.vp.scale, blocked: (x, y) => this.isBlocked(x, y), sing: [] });
          c.Vref = this.res.V;
          if (this.opt.heat) c.heat = this._heatMap(vel, b);
        } catch (e) { c.error = String(e && e.message || e); }
      }
      c.ms = performance.now() - t0; this.cache = c;
    }

    /** Cp heat map: Cp = 1 - (|V|/V_inf)^2 sampled on a coarse grid (6 px cells) into a small offscreen canvas. */
    _heatMap(vel, b) {
      const cell = 6, w = Math.ceil(this.vp.W / cell), h = Math.ceil(this.vp.H / cell), cv = document.createElement('canvas');
      cv.width = w; cv.height = h; const ctx = cv.getContext('2d'), img = ctx.createImageData(w, h), V = this.res.V;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const x = b.xmin + ((i + 0.5) * cell) / this.vp.scale, y = b.ymax - ((j + 0.5) * cell) / this.vp.scale, o = 4 * (j * w + i);
        if (this.isBlocked(x, y)) continue;                                    // leave the airfoil transparent
        const q = vel(x, y), cp = 1 - (Math.hypot(q.u, q.v) / V) ** 2, c = cpRGB(cp);
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 150;
      }
      ctx.putImageData(img, 0, 0);
      return { canvas: cv, xmin: b.xmin, ymax: b.ymax, cell, scale: this.vp.scale };
    }

    // ------------------------------------------------------------------ drawing
    draw() {
      const vp = this.vp, ctx = this.canvas.getContext('2d'), W = vp.W, H = vp.H, r = this.res;
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      const c = this.cache, hm = this.opt.heat && c.heat;
      if (hm) {                       // cached in world coordinates: pan/zoom just re-maps it until the next compute
        const k = vp.scale / hm.scale, x0 = vp.px(hm.xmin), y0 = vp.py(hm.ymax);
        ctx.imageSmoothingEnabled = true; ctx.drawImage(hm.canvas, x0, y0, hm.canvas.width * hm.cell * k, hm.canvas.height * hm.cell * k);
      }
      this._grid(ctx);
      ctx.strokeStyle = '#2a6fb0'; ctx.lineWidth = 1.3; ctx.fillStyle = '#2a6fb0';
      ctx.globalAlpha = this.anim && this.anim.opt.playing ? 0.45 : 1;
      if (this.opt.showLines) for (const L of c.lines) {
        ctx.beginPath(); for (let i = 0; i < L.x.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, vp.px(L.x[i]), vp.py(L.y[i])); ctx.stroke();
        if (this.opt.arrows && L.x.length > 6) this._arrow(ctx, L);
      }
      ctx.globalAlpha = 1;
      if (r) {
        const g = r.geom, PX = [], PY = [];
        for (let i = 0; i <= g.N; i++) { const q = this.toWind(g.x[i], g.y[i]); PX.push(vp.px(q[0])); PY.push(vp.py(q[1])); }       // pixel coordinates of the vertices
        ctx.beginPath(); for (let i = 0; i < g.N; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, PX[i], PY[i]); ctx.closePath();
        ctx.fillStyle = '#e4e4e4'; ctx.fill(); ctx.strokeStyle = '#333'; ctx.lineWidth = 2; ctx.stroke();
        if (this.opt.cpSurface) {                       // outline coloured panel by panel with the surface Cp
          ctx.lineWidth = 5; ctx.lineCap = 'butt';
          for (let j = 0; j < g.N; j++) {
            const col = cpRGB(r.Cp[j]); ctx.strokeStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
            ctx.beginPath(); ctx.moveTo(PX[j], PY[j]); ctx.lineTo(PX[j + 1], PY[j + 1]); ctx.stroke();
          }
          ctx.strokeStyle = '#333'; ctx.lineWidth = 1; ctx.beginPath(); for (let i = 0; i < g.N; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, PX[i], PY[i]); ctx.closePath(); ctx.stroke();
        }
        if (this.opt.showStag && r.stagnation) {
          const sq = this.toWind(r.stagnation.x, r.stagnation.y);
          ctx.beginPath(); ctx.arc(vp.px(sq[0]), vp.py(sq[1]), 4.5, 0, 2 * Math.PI);
          ctx.fillStyle = '#d22'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
        }
        this._freestream(ctx, this.frame === 'wind' ? 0 : r.alpha);
        if (this.opt.cpSurface || this.opt.heat) this._legend(ctx);
      }
      const msg = c.error || this.error;
      if (msg) { ctx.fillStyle = '#b00'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('Error: ' + msg, 10, H - 10); }
    }
    /** Badge: arrow showing the freestream direction relative to the (horizontal) chord. */
    _freestream(ctx, alpha) {
      const x0 = 50, y0 = 38, L = 28;
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(6, 6, 100, 84);
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(-alpha); ctx.strokeStyle = ctx.fillStyle = '#333'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L - 4, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(L, 0); ctx.lineTo(L - 9, -5); ctx.lineTo(L - 9, 5); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#333'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('α = ' + (+this.alphaDeg.toFixed(2)) + '°', 12, 72);
    }

    /** Colour bar for Cp, bottom-left of the canvas. */
    _legend(ctx) {
      const x = 12, y = this.vp.H - 44, w = 150, h = 10;
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(x - 6, y - 16, w + 12, 44);
      for (let i = 0; i < w; i++) { const cp = -1.5 + (2.5 * i) / (w - 1), c = cpRGB(cp); ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; ctx.fillRect(x + i, y, 1, h); }
      ctx.strokeStyle = '#999'; ctx.strokeRect(x, y, w, h); ctx.fillStyle = '#333'; ctx.font = '11px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('Cp', x, y - 4); ctx.fillText('≤ −1.5', x, y + 22); ctx.textAlign = 'center'; ctx.fillText('0', x + (1.5 / 2.5) * w, y + 22); ctx.textAlign = 'right'; ctx.fillText('1', x + w, y + 22);
    }

    _readout(x, y) {
      const r = this.res; if (!r) return;
      const [bx, by] = this.toBody(x, y);
      if (r.contains(bx, by)) { this.onReadout({ x, y, inside: true }); return; }
      const w = this.velocity()(x, y), V = Math.hypot(w.u, w.v);          // displayed-frame velocity components
      this.onReadout({ x, y, u: w.u, v: w.v, V, Cp: 1 - (V / r.V) ** 2 });
    }
  }

  // ====================================================================================
  // Cp plot: -Cp against x/c, the textbook way (suction, i.e. negative Cp, plotted UP).
  // ====================================================================================
  function drawCpPlot(canvas, r, o = {}) {
    const dpr = root.devicePixelRatio || 1, W = canvas.clientWidth || 300, H = canvas.clientHeight || 190;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    if (!r) return;
    const L = 34, R = 8, T = 10, B = 26;
    // y range: show -Cp from (at least) -1.2 to +1.2, wider when there is a strong suction peak
    let lo = -1.2, hi = 1.2;
    for (const cp of r.Cp) { hi = Math.max(hi, -cp); lo = Math.min(lo, -cp); }
    hi = Math.ceil(hi * 2) / 2; lo = Math.floor(lo * 2) / 2;
    const X = (x) => L + x * (W - L - R), Y = (v) => T + ((hi - v) / (hi - lo)) * (H - T - B);
    ctx.strokeStyle = '#eee'; ctx.fillStyle = '#555'; ctx.font = '10.5px sans-serif'; ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    // tick spacing: the smallest "nice" step that keeps labels at least 16 px apart, so the axis stays readable at any range
    const pxPer = (H - T - B) / (hi - lo);
    const step = [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100].find((s) => s * pxPer >= 16) || 100;
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) {
      ctx.strokeStyle = Math.abs(v) < 1e-9 ? '#999' : '#eee'; ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(W - R, Y(v)); ctx.stroke();
      ctx.fillText(+v.toFixed(2), L - 4, Y(v) + 3.5);
    }
    ctx.textAlign = 'center';
    for (let x = 0; x <= 1.0001; x += 0.25) { ctx.strokeStyle = '#eee'; ctx.beginPath(); ctx.moveTo(X(x), T); ctx.lineTo(X(x), H - B); ctx.stroke(); ctx.fillText(x.toFixed(2), X(x), H - B + 12); }
    ctx.fillText('x / c', (L + W - R) / 2, H - 2);
    ctx.save(); ctx.translate(10, (T + H - B) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('−Cp', 0, 0); ctx.restore();
    // two curves: upper surface (blue) and lower surface (orange), drawn as lines through the panel control points
    for (const up of [false, true]) {
      ctx.strokeStyle = up ? '#2a6fb0' : '#e8891d'; ctx.lineWidth = 1.6; ctx.beginPath(); let first = true;
      const idx = []; for (let i = 0; i < r.x.length; i++) if (r.upper[i] === up) idx.push(i);
      idx.sort((a, b) => r.x[a] - r.x[b]);
      for (const i of idx) { (first ? ctx.moveTo : ctx.lineTo).call(ctx, X(r.x[i]), Y(-r.Cp[i])); first = false; }
      ctx.stroke();
    }
    if (o.exact && r.exactCp) {                      // exact (conformal-mapping) Cp, dashed black, same panel ordering
      for (const up of [false, true]) {
        const idx = []; for (let i = 0; i < r.x.length; i++) if (r.upper[i] === up) idx.push(i);
        idx.sort((a, b) => r.x[a] - r.x[b]);
        ctx.strokeStyle = '#111'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 3]); ctx.beginPath();
        idx.forEach((i, k) => (k ? ctx.lineTo : ctx.moveTo).call(ctx, X(r.x[i]), Y(-r.exactCp[i]))); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (r.stagnation) {                              // front stagnation point: Cp = 1
      ctx.beginPath(); ctx.arc(X(r.stagnation.x), Y(-1), 4, 0, 2 * Math.PI); ctx.fillStyle = '#d22'; ctx.fill();
    }
    ctx.textAlign = 'left'; ctx.font = '11px sans-serif';
    ctx.fillStyle = '#2a6fb0'; ctx.fillText('upper', L + 6, T + 10); ctx.fillStyle = '#e8891d'; ctx.fillText('lower', L + 46, T + 10); ctx.fillStyle = '#d22'; ctx.fillText('● stagnation', L + 88, T + 10); if (o.exact && r.exactCp) { ctx.fillStyle = '#111'; ctx.fillText('- - exact', L + 170, T + 10); }
  }

  UI.AirfoilView = AirfoilView; UI.drawCpPlot = drawCpPlot; UI.thinAirfoilCl = thinAirfoilCl; UI.thinAirfoilCm = thinAirfoilCm; UI.cpRGB = cpRGB;
})(typeof globalThis !== 'undefined' ? globalThis : window);
