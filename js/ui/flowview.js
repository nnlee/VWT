/* ============================================================================
 * flowview.js -- draws the Build-a-flow canvas and handles mouse interaction
 * ----------------------------------------------------------------------------
 * compute(): everything expensive (bodies, stagnation points, streamlines) in WORLD
 *            coordinates; cached, so panning and zooming just re-draws the cache and
 *            the cache is rebuilt shortly after the view stops changing.
 * draw():    pure drawing from the cache.
 * No physics here beyond calling Aero.Flow.velocity / Aero.Flow.cp.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, UI = Aero.UI;

  const COLORS = { line: '#2a6fb0', body: '#e4e4e4', bodyEdge: '#333', grid: '#ececec', axis: '#bbb', text: '#555', source: '#e8891d', sink: '#3b82c4', vortex: '#8e44ad', doublet: '#2e9b5a', stag: '#d22' };

  class FlowView {
    constructor(canvas, store, opt = {}) {
      this.canvas = canvas; this.store = store; this.vp = new UI.Viewport(canvas, { scale: 110 });
      this.opt = Object.assign({ hideInterior: true, showStag: true, arrows: true, showLines: true, spacingPx: 18 }, opt);
      this.cache = { lines: [], bodies: [], stag: [], ms: 0, error: null, Vref: 1 };
      this.hover = null; this.drag = null; this.timer = null; this.onReadout = () => {}; this.onEdit = () => {};
      this.vp.onChange = (kind) => { this.draw(); this.scheduleCompute(kind === 'pan' ? 220 : 120); if (kind === 'zoom' && this.anim) { clearTimeout(this._rz); this._rz = setTimeout(() => this.anim.respawnAll(), 150); } };
      store.onChange(() => { this.scheduleCompute(0); if (this.anim) this.anim.setCount(); });
      this._wire();
      this.anim = opt.animCanvas ? new UI.Particles(opt.animCanvas, this) : null;
    }

    resize() { this.vp.resize(); if (this.anim) this.anim.resize(); }

    // ---- hooks that the particle system (and AirfoilView) use, so they need not know where the flow comes from
    hasFlow() { return this.store.items.length > 0; }
    singularities() { return this.store.items.filter((e) => 'x0' in e).map((e) => ({ x: e.x0, y: e.y0 })); }
    isBlocked(x, y) {                       // is (x, y) inside a closed body that is hidden?
      if (!this.opt.hideInterior) return false;
      for (const p of this.cache.bodies) if (UI.inPolygon(p, x, y)) return true;
      return false;
    }
    velocity() { const els = this.store.items; return (x, y) => Aero.Flow.velocity(els, x, y); }

    scheduleCompute(delay) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.compute(); this.draw(); }, delay);
      if (delay === 0) { clearTimeout(this.timer); this.compute(); this.draw(); }
    }

    // ------------------------------------------------------------------ expensive part
    compute() {
      const t0 = performance.now(), els = this.store.items, vel = this.velocity(), b = this.vp.bounds();
      const c = { lines: [], bodies: [], branches: [], stag: [], ms: 0, error: null };
      try {
        if (els.length) {
          const sing = els.filter((e) => 'x0' in e).map((e) => ({ x: e.x0, y: e.y0 }));
          const found = UI.findBodies(vel, b, { avoid: sing });
          c.stag = UI.findStagnation(vel, b, { avoid: sing });       // all stagnation points (also non-closing ones)
          c.bodies = found.bodies; c.branches = found.branches;
          const bodies = c.bodies, hide = this.opt.hideInterior;
          const blocked = hide && bodies.length ? (x, y) => { for (const p of bodies) if (UI.inPolygon(p, x, y)) return true; return false; } : null;
          if (this.opt.showLines) c.lines = UI.evenStreamlines(vel, b, { dsep: this.opt.spacingPx / this.vp.scale, blocked, sing });
          c.Vref = this._refSpeed(vel, b, sing, blocked);
        }
      } catch (e) { c.error = String(e && e.message || e); }
      c.ms = performance.now() - t0; this.cache = c;
    }

    /** Reference speed for the animation/colours: the freestream speed if there is a uniform flow, else the median speed in view. */
    _refSpeed(vel, b, sing, blocked) {
      const Vinf = Aero.Flow.freestreamSpeed(this.store.items);
      if (Vinf > 1e-9) return Vinf;
      const sp = [], rS = 12 / this.vp.scale;
      for (let i = 0; i < 24; i++) for (let j = 0; j < 16; j++) {
        const x = b.xmin + ((b.xmax - b.xmin) * (i + 0.5)) / 24, y = b.ymin + ((b.ymax - b.ymin) * (j + 0.5)) / 16;
        if ((blocked && blocked(x, y)) || sing.some((q) => Math.hypot(q.x - x, q.y - y) < rS)) continue;
        const w = vel(x, y), m = Math.hypot(w.u, w.v); if (m === m && m < 1e9) sp.push(m);
      }
      sp.sort((p, q) => p - q);
      return sp.length ? Math.max(sp[Math.floor(sp.length / 2)], 1e-9) : 1;
    }

    // ------------------------------------------------------------------ drawing
    draw() {
      const vp = this.vp, ctx = this.canvas.getContext('2d'), W = vp.W, H = vp.H;
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      this._grid(ctx);
      const c = this.cache;
      for (const p of c.bodies) {          // bodies are always outlined; only their interior streamlines are optional
        ctx.beginPath(); p.x.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, vp.px(x), vp.py(p.y[i]))); ctx.closePath();
        ctx.fillStyle = this.opt.hideInterior ? COLORS.body : 'rgba(200,200,200,0.25)'; ctx.fill();
        ctx.strokeStyle = COLORS.bodyEdge; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.strokeStyle = COLORS.bodyEdge; ctx.lineWidth = 2;                  // dividing streamlines (open bodies such as the half body)
      for (const br of c.branches) {
        if (br.x.length < 3) continue;
        if (this.opt.hideInterior && c.bodies.some((p) => UI.inPolygon(p, br.x[1], br.y[1]) && UI.inPolygon(p, br.x[br.x.length - 1], br.y[br.y.length - 1]))) continue;     // a loop that lies entirely inside a body
        ctx.beginPath(); for (let i = 0; i < br.x.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, vp.px(br.x[i]), vp.py(br.y[i])); ctx.stroke();
      }
      ctx.strokeStyle = COLORS.line; ctx.lineWidth = 1.3; ctx.fillStyle = COLORS.line;
      ctx.globalAlpha = this.anim && this.anim.opt.playing ? 0.45 : 1;        // fainter under moving particles
      if (this.opt.showLines) for (const L of c.lines) {
        ctx.beginPath(); for (let i = 0; i < L.x.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, vp.px(L.x[i]), vp.py(L.y[i])); ctx.stroke();
        if (this.opt.arrows && L.x.length > 6) this._arrow(ctx, L);
      }
      ctx.globalAlpha = 1;
      if (this.opt.showStag) for (const s of c.stag) {
        if (this.opt.hideInterior && c.bodies.some((p) => UI.inPolygon(p, s.x, s.y))) continue;    // a stagnation point inside a body is not part of the flow you see
        const x = vp.px(s.x), y = vp.py(s.y);
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, 2 * Math.PI); ctx.fillStyle = COLORS.stag; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      }
      for (const e of this.store.items) this._marker(ctx, e);
      this._uniformBadge(ctx);
      if (c.error) { ctx.fillStyle = '#b00'; ctx.font = '12px sans-serif'; ctx.fillText('Drawing error: ' + c.error, 10, H - 10); }
    }

    _niceStep(target) {
      const p = Math.pow(10, Math.floor(Math.log10(target))), m = target / p;
      return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
    }
    _grid(ctx) {
      const vp = this.vp, b = vp.bounds(), step = this._niceStep(70 / vp.scale);
      ctx.font = '11px sans-serif'; ctx.lineWidth = 1;
      for (let x = Math.ceil(b.xmin / step) * step; x <= b.xmax; x += step) {
        const X = vp.px(x); ctx.strokeStyle = Math.abs(x) < 1e-9 ? COLORS.axis : COLORS.grid; ctx.beginPath(); ctx.moveTo(X, 0); ctx.lineTo(X, vp.H); ctx.stroke();
        ctx.fillStyle = COLORS.text; ctx.textAlign = 'center'; ctx.fillText(+x.toFixed(6), X, vp.H - 4);
      }
      for (let y = Math.ceil(b.ymin / step) * step; y <= b.ymax; y += step) {
        const Y = vp.py(y); ctx.strokeStyle = Math.abs(y) < 1e-9 ? COLORS.axis : COLORS.grid; ctx.beginPath(); ctx.moveTo(0, Y); ctx.lineTo(vp.W, Y); ctx.stroke();
        ctx.fillStyle = COLORS.text; ctx.textAlign = 'left'; ctx.fillText(+y.toFixed(6), 4, Y - 3);
      }
    }
    _arrow(ctx, L) {                       // small arrowhead near the middle of each streamline, pointing downstream
      const vp = this.vp, i = Math.floor(L.x.length / 2), j = Math.min(i + 1, L.x.length - 1), k = Math.max(i - 1, 0);
      const x = vp.px(L.x[i]), y = vp.py(L.y[i]), a = Math.atan2(vp.py(L.y[j]) - vp.py(L.y[k]), vp.px(L.x[j]) - vp.px(L.x[k]));
      if (x < 0 || x > vp.W || y < 0 || y > vp.H) return;
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-4, -3.2); ctx.lineTo(-4, 3.2); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    _marker(ctx, e) {
      if (!('x0' in e)) return;
      const vp = this.vp, x = vp.px(e.x0), y = vp.py(e.y0), r = 9, sel = (this.hover === e.id || (this.drag && this.drag.id === e.id));
      if (x < -20 || x > vp.W + 20 || y < -20 || y > vp.H + 20) return;
      const col = e.type === 'source' ? (e.strength >= 0 ? COLORS.source : COLORS.sink) : COLORS[e.type];
      ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = sel ? 3 : 1.5; ctx.strokeStyle = sel ? '#000' : '#fff'; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = 1.8;
      if (e.type === 'source') { ctx.beginPath(); ctx.moveTo(x - 4, y); ctx.lineTo(x + 4, y); if (e.strength >= 0) { ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); } ctx.stroke(); }
      if (e.type === 'vortex') {              // circular arrow: clockwise on screen for Gamma > 0
        const cw = e.gamma >= 0, rr = 4.2, s0 = cw ? -2.4 : -0.74, e0 = cw ? 0.7 : 2.44;
        ctx.beginPath(); ctx.arc(x, y, rr, s0, e0, !cw); ctx.stroke();
        const px = x + rr * Math.cos(e0), py = y + rr * Math.sin(e0), tx = cw ? -Math.sin(e0) : Math.sin(e0), ty = cw ? Math.cos(e0) : -Math.cos(e0);
        ctx.beginPath(); ctx.moveTo(px + 3.5 * tx, py + 3.5 * ty); ctx.lineTo(px - tx - 3 * ty, py - ty + 3 * tx); ctx.lineTo(px - tx + 3 * ty, py - ty - 3 * tx); ctx.closePath(); ctx.fill();
      }
      if (e.type === 'doublet') {             // axis arrow from source side to sink side (+x for kappa > 0)
        const s = e.kappa >= 0 ? 1 : -1; ctx.beginPath(); ctx.moveTo(x - 5 * s, y); ctx.lineTo(x + 5 * s, y); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x + 6 * s, y); ctx.lineTo(x + 1 * s, y - 3.5); ctx.lineTo(x + 1 * s, y + 3.5); ctx.closePath(); ctx.fill();
      }
    }
    _uniformBadge(ctx) {
      const us = this.store.items.filter((e) => e.type === 'uniform'); if (!us.length) return;
      const V = Aero.Flow.freestreamSpeed(this.store.items);
      const u = this.store.items.reduce((s, e) => s + (e.type === 'uniform' ? e.V * Math.cos(e.alpha) : 0), 0), v = this.store.items.reduce((s, e) => s + (e.type === 'uniform' ? e.V * Math.sin(e.alpha) : 0), 0);
      const x0 = 50, y0 = 38, L = 28, a = Math.atan2(v, u);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(6, 6, 90, 84);
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(-a); ctx.strokeStyle = ctx.fillStyle = '#333'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-L, 0); ctx.lineTo(L - 4, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(L, 0); ctx.lineTo(L - 9, -5); ctx.lineTo(L - 9, 5); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#333'; ctx.font = '12px sans-serif'; ctx.textAlign = 'left'; ctx.fillText('V∞ = ' + (+V.toFixed(3)), 12, 72);
    }

    // ------------------------------------------------------------------ interaction
    _hit(px, py) {
      let best = null, bd = 12;
      for (const e of this.store.items) if ('x0' in e) { const d = Math.hypot(this.vp.px(e.x0) - px, this.vp.py(e.y0) - py); if (d < bd) { bd = d; best = e; } }
      return best;
    }
    _wire() {
      const cv = this.canvas, vp = this.vp, pos = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
      cv.style.touchAction = 'none';
      cv.addEventListener('pointerdown', (ev) => {
        const [x, y] = pos(ev), hit = this._hit(x, y); cv.setPointerCapture(ev.pointerId);
        this.drag = hit ? { kind: 'el', id: hit.id, moved: false, ox: hit.x0 - vp.wx(x), oy: hit.y0 - vp.wy(y) } : { kind: 'pan', x, y, moved: false };
      });
      cv.addEventListener('pointermove', (ev) => {
        const [x, y] = pos(ev), d = this.drag;
        if (d) {
          if (d.kind === 'pan') { if (Math.hypot(x - d.x, y - d.y) > 2) d.moved = true; vp.panBy(x - d.x, y - d.y); d.x = x; d.y = y; }
          else {
            if (!d.moved && Math.hypot((vp.wx(x) + d.ox - this.store.get(d.id).x0) * vp.scale, (vp.wy(y) + d.oy - this.store.get(d.id).y0) * vp.scale) < 3) return;
            d.moved = true; let nx = vp.wx(x) + d.ox, ny = vp.wy(y) + d.oy;
            if (ev.shiftKey) { nx = Math.round(nx * 10) / 10; ny = Math.round(ny * 10) / 10; }        // shift = snap to 0.1
            this.store.update(d.id, { x0: nx, y0: ny });
            this._pendingDrag = true; if (!this._raf) this._raf = requestAnimationFrame(() => { this._raf = null; this.compute(); this.draw(); });
          }
          return;
        }
        const h = this._hit(x, y); const hid = h ? h.id : null;
        if (hid !== this.hover) { this.hover = hid; this.draw(); }
        cv.style.cursor = h ? 'grab' : 'default';
        this._readout(vp.wx(x), vp.wy(y));
      });
      const end = (ev) => {
        const d = this.drag; this.drag = null;
        if (!d) return;
        if (d.kind === 'el' && !d.moved) this.onEdit(d.id);
        if (d.kind === 'pan') this.scheduleCompute(0);
        if (d.kind === 'el') this.scheduleCompute(0);
      };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      cv.addEventListener('pointerleave', () => { if (!this.drag) { this.hover = null; this.draw(); this.onReadout(null); } });
      cv.addEventListener('wheel', (ev) => { ev.preventDefault(); const [x, y] = pos(ev); vp.zoomAt(x, y, Math.exp(-ev.deltaY * 0.0015)); }, { passive: false });
      cv.addEventListener('dblclick', (ev) => { if (!this._hit(...pos(ev))) vp.reset(); });
    }
    _readout(x, y) {
      const els = this.store.items; if (!els.length) { this.onReadout({ x, y }); return; }
      const w = Aero.Flow.velocity(els, x, y), V = Math.hypot(w.u, w.v), Vinf = Aero.Flow.freestreamSpeed(els);
      this.onReadout({ x, y, u: w.u, v: w.v, V, Cp: Vinf > 1e-12 && V === V ? 1 - (V / Vinf) ** 2 : null });
    }
  }
  UI.FlowView = FlowView;
})(typeof globalThis !== 'undefined' ? globalThis : window);
