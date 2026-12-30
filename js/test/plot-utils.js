/* ============================================================================
 * plot-utils.js -- minimal canvas plotting for the TEST HARNESS ONLY.
 * Not the final renderer (that is Stage 4). No physics in here: every function
 * takes a callback f(x,y) so it works with any flow.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = (root.Aero = root.Aero || {});
  const Plot = {};

  /** World->pixel mapping with EQUAL x/y scale (circles stay circles). */
  Plot.makeView = function (canvas, xmin, xmax, ymin, ymax) {
    const W = canvas.width, H = canvas.height;
    const s = Math.min(W / (xmax - xmin), H / (ymax - ymin));
    const cx = (xmin + xmax) / 2, cy = (ymin + ymax) / 2;
    return {
      W, H, s, cx, cy,
      px: (x) => W / 2 + (x - cx) * s,
      py: (y) => H / 2 - (y - cy) * s,
      xmin: cx - W / 2 / s, xmax: cx + W / 2 / s,
      ymin: cy - H / 2 / s, ymax: cy + H / 2 / s,
    };
  };

  Plot.clear = function (ctx, view, bg = '#fff') {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, view.W, view.H);
  };

  /**
   * Draw contour lines f(x,y) = level using simple marching squares.
   * opts: n (grid nodes across x, kept EVEN so no node sits on y=0),
   *       maxCellRange (skip cells whose corner values differ by more than
   *       this -- hides the atan2 branch-cut jump of a source's psi),
   *       color, lineWidth.
   */
  Plot.contour = function (ctx, view, f, levels, opts = {}) {
    let nx = opts.n || 200; if (nx % 2) nx++;
    let ny = Math.round(nx * view.H / view.W); if (ny % 2) ny++;
    const maxRange = opts.maxCellRange === undefined ? Infinity : opts.maxCellRange;
    const dx = (view.xmax - view.xmin) / (nx - 1), dy = (view.ymax - view.ymin) / (ny - 1);
    const val = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) val[j * nx + i] = f(view.xmin + i * dx, view.ymin + j * dy);

    ctx.strokeStyle = opts.color || '#1f5fa8';
    ctx.lineWidth = opts.lineWidth || 1;
    for (const L of levels) {
      ctx.beginPath();
      for (let j = 0; j < ny - 1; j++) {
        for (let i = 0; i < nx - 1; i++) {
          const v0 = val[j * nx + i], v1 = val[j * nx + i + 1];
          const v2 = val[(j + 1) * nx + i + 1], v3 = val[(j + 1) * nx + i];
          if (v0 !== v0 || v1 !== v1 || v2 !== v2 || v3 !== v3) continue; // NaN
          const lo = Math.min(v0, v1, v2, v3), hi = Math.max(v0, v1, v2, v3);
          if (hi - lo > maxRange || L < lo || L > hi) continue;
          const x0 = view.xmin + i * dx, y0 = view.ymin + j * dy;
          const pts = [];
          const edge = (a, b, xa, ya, xb, yb) => {
            if ((a >= L) !== (b >= L)) {
              const t = (L - a) / (b - a);
              pts.push([xa + t * (xb - xa), ya + t * (yb - ya)]);
            }
          };
          edge(v0, v1, x0, y0, x0 + dx, y0);              // bottom
          edge(v1, v2, x0 + dx, y0, x0 + dx, y0 + dy);    // right
          edge(v3, v2, x0, y0 + dy, x0 + dx, y0 + dy);    // top
          edge(v0, v3, x0, y0, x0, y0 + dy);              // left
          for (let k = 0; k + 1 < pts.length; k += 2) {
            ctx.moveTo(view.px(pts[k][0]), view.py(pts[k][1]));
            ctx.lineTo(view.px(pts[k + 1][0]), view.py(pts[k + 1][1]));
          }
        }
      }
      ctx.stroke();
    }
  };

  /** Arrow plot of a velocity field. vel(x,y) -> {u,v}. */
  Plot.quiver = function (ctx, view, vel, opts = {}) {
    const nx = opts.nx || 28;
    const spacing = (view.xmax - view.xmin) / nx;
    const maxSpeed = opts.maxSpeed || 1;
    const mask = opts.mask || (() => false);
    ctx.strokeStyle = ctx.fillStyle = opts.color || '#444';
    ctx.lineWidth = 1;
    for (let y = view.ymin + spacing / 2; y < view.ymax; y += spacing) {
      for (let x = view.xmin + spacing / 2; x < view.xmax; x += spacing) {
        if (mask(x, y)) continue;
        const w = vel(x, y);
        const sp = Math.hypot(w.u, w.v);
        if (!(sp === sp) || sp === 0) continue;
        const len = spacing * view.s * 0.95 * Math.min(sp / maxSpeed, 1);
        const ang = Math.atan2(-w.v, w.u); // canvas y is flipped
        const x1 = view.px(x), y1 = view.py(y);
        const x2 = x1 + len * Math.cos(ang), y2 = y1 + len * Math.sin(ang);
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        const h = Math.min(5, len * 0.4);
        ctx.beginPath(); ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - h * Math.cos(ang - 0.4), y2 - h * Math.sin(ang - 0.4));
        ctx.lineTo(x2 - h * Math.cos(ang + 0.4), y2 - h * Math.sin(ang + 0.4));
        ctx.closePath(); ctx.fill();
      }
    }
  };

  /** Filled disc (+ optional dashed outline) in world coordinates. */
  Plot.disc = function (ctx, view, cx, cy, R, fill, stroke, dashed) {
    ctx.beginPath(); ctx.arc(view.px(cx), view.py(cy), R * view.s, 0, 2 * Math.PI);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) {
      ctx.strokeStyle = stroke; ctx.lineWidth = 1.5;
      ctx.setLineDash(dashed ? [5, 4] : []); ctx.stroke(); ctx.setLineDash([]);
    }
  };

  Plot.dot = function (ctx, view, x, y, color, label) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(view.px(x), view.py(y), 4, 0, 2 * Math.PI); ctx.fill();
    if (label) { ctx.font = '12px sans-serif'; ctx.fillText(label, view.px(x) + 6, view.py(y) - 6); }
  };

  /**
   * Simple x-y chart. series: [{x:[], y:[], kind:'line'|'points', color, label}]
   * opts: xmin,xmax,ymin,ymax, invertY (true -> ymin is at the TOP, as is
   * customary for Cp plots), xlabel, ylabel, xticks, yticks
   */
  Plot.xy = function (canvas, series, o) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height, L = 55, R = 15, T = 15, B = 40;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const X = (x) => L + (x - o.xmin) / (o.xmax - o.xmin) * (W - L - R);
    const Y = (y) => o.invertY
      ? T + (y - o.ymin) / (o.ymax - o.ymin) * (H - T - B)
      : H - B - (y - o.ymin) / (o.ymax - o.ymin) * (H - T - B);
    ctx.font = '11px sans-serif'; ctx.fillStyle = '#333'; ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1;
    for (const t of o.xticks) { ctx.beginPath(); ctx.moveTo(X(t), T); ctx.lineTo(X(t), H - B); ctx.stroke(); ctx.textAlign = 'center'; ctx.fillText(t, X(t), H - B + 14); }
    for (const t of o.yticks) { ctx.beginPath(); ctx.moveTo(L, Y(t)); ctx.lineTo(W - R, Y(t)); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(t, L - 5, Y(t) + 4); }
    ctx.strokeStyle = '#000'; ctx.strokeRect(L, T, W - L - R, H - T - B);
    ctx.textAlign = 'center'; ctx.fillText(o.xlabel || '', (L + W - R) / 2, H - 6);
    ctx.save(); ctx.translate(13, (T + H - B) / 2); ctx.rotate(-Math.PI / 2); ctx.fillText(o.ylabel || '', 0, 0); ctx.restore();
    let ly = T + 14;
    for (const s of series) {
      ctx.strokeStyle = ctx.fillStyle = s.color || '#000';
      if (s.kind === 'points') {
        for (let i = 0; i < s.x.length; i++) { ctx.beginPath(); ctx.arc(X(s.x[i]), Y(s.y[i]), 3, 0, 2 * Math.PI); ctx.fill(); }
      } else {
        ctx.lineWidth = 1.5; ctx.beginPath();
        for (let i = 0; i < s.x.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(s.x[i]), Y(s.y[i]));
        ctx.stroke();
      }
      if (s.label) { ctx.textAlign = 'left'; ctx.fillText(s.label, L + 10, ly); ly += 14; }
    }
  };

  /** Polyline through world points. opts: color, lineWidth, dash([a,b]), closed */
  Plot.polyline = function (ctx, view, xs, ys, opts = {}) {
    if (!xs.length) return;
    ctx.beginPath();
    for (let i = 0; i < xs.length; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, view.px(xs[i]), view.py(ys[i]));
    if (opts.closed) ctx.closePath();
    ctx.strokeStyle = opts.color || '#000'; ctx.lineWidth = opts.lineWidth || 1;
    ctx.setLineDash(opts.dash || []); ctx.stroke(); ctx.setLineDash([]);
  };

  Aero.Plot = Plot;
})(typeof globalThis !== 'undefined' ? globalThis : window);
