/* ============================================================================
 * flowtools.js -- geometry helpers for drawing ANY flow (no physics of its own)
 * ----------------------------------------------------------------------------
 * Everything here takes a velocity function vel(x,y) -> {u,v} (e.g. built from
 * Aero.Flow.velocity(elements, x, y)) and works in WORLD coordinates.
 *
 *   evenStreamlines  evenly spaced streamlines (Jobard & Lefer, 1997), so the line
 *                    density does not depend on the flow and no seed line is needed.
 *   findStagnation   points where V = 0, by Newton iteration from a grid of starts.
 *   findBodies       closed "dividing streamlines": streamlines leaving a stagnation
 *                    point that come back to one. The fluid inside them never mixes
 *                    with the outside flow, so they behave like solid bodies
 *                    (cylinder, Rankine oval, ...).
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = (root.Aero = root.Aero || {});
  const UI = (Aero.UI = Aero.UI || {});

  /** Point in polygon (ray casting). poly = {x:[], y:[], bbox:[xmin,xmax,ymin,ymax]} */
  function inPolygon(poly, x, y) {
    const b = poly.bbox;
    if (x < b[0] || x > b[1] || y < b[2] || y > b[3]) return false;
    let inside = false;
    const px = poly.x, py = poly.y;
    for (let i = 0, j = px.length - 1; i < px.length; j = i++) {
      if ((py[i] > y) !== (py[j] > y) && x < ((px[j] - px[i]) * (y - py[i])) / (py[j] - py[i]) + px[i]) inside = !inside;
    }
    return inside;
  }
  function makePoly(xs, ys) {
    return { x: xs, y: ys, bbox: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] };
  }

  // ---------------------------------------------------------------------------
  // Stagnation points
  // ---------------------------------------------------------------------------
  /**
   * @param vel     velocity function
   * @param b       search window {xmin,xmax,ymin,ymax}
   * @param opt     {n=48 starts per side, tol, avoid:[{x,y}] points to stay away from (singularities)}
   * @returns [{x, y, saddle: bool, dir: [ex,ey] unstable (outgoing) direction}]
   */
  function findStagnation(vel, b, opt = {}) {
    const n = opt.n || 48, W = b.xmax - b.xmin, H = b.ymax - b.ymin, L = Math.max(W, H);
    const h = 1e-6 * L, avoid = opt.avoid || [], found = [];
    const Vref = (() => { let m = 0; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const w = vel(b.xmin + (W * i) / 8, b.ymin + (H * j) / 8); const s = Math.hypot(w.u, w.v); if (s === s && s < 1e6) m = Math.max(m, s); } return m; })();
    if (Vref <= 1e-300) return [];                                   // identically zero field (no elements): nothing to report
    const tol = 1e-9 * Vref;
    const near = (x, y, r) => avoid.some((p) => Math.hypot(p.x - x, p.y - y) < r);
    for (let i = 0; i <= n; i++) {
      for (let j = 0; j <= n; j++) {
        let x = b.xmin + (W * i) / n, y = b.ymin + (H * j) / n, ok = false;
        for (let it = 0; it < 30; it++) {
          const w = vel(x, y);
          if (!(w.u === w.u && w.v === w.v)) break;
          if (Math.hypot(w.u, w.v) < tol) { ok = true; break; }
          const wx = vel(x + h, y), wy = vel(x, y + h);
          const a = (wx.u - w.u) / h, c = (wx.v - w.v) / h, bb = (wy.u - w.u) / h, d = (wy.v - w.v) / h;   // J = [[a,bb],[c,d]]
          const det = a * d - bb * c;
          if (!(Math.abs(det) > 1e-14)) break;
          let dx = (-w.u * d + w.v * bb) / det, dy = (-a * w.v + c * w.u) / det;
          const st = Math.hypot(dx, dy), cap = 0.2 * L;
          if (st > cap) { dx *= cap / st; dy *= cap / st; }                      // damp wild first steps
          x += dx; y += dy;
          if (x < b.xmin - 0.5 * W || x > b.xmax + 0.5 * W || y < b.ymin - 0.5 * H || y > b.ymax + 0.5 * H) break;
        }
        if (!ok || near(x, y, 1e-3 * L)) continue;
        if (found.some((p) => Math.hypot(p.x - x, p.y - y) < 1e-4 * L)) continue;
        // classify with the Jacobian: incompressible => eigenvalues +-mu with mu^2 = a^2 + b c
        const wx = vel(x + h, y), wy = vel(x, y + h), w0 = vel(x, y);
        const a = (wx.u - w0.u) / h, c = (wx.v - w0.v) / h, bb = (wy.u - w0.u) / h, d = (wy.v - w0.v) / h;
        const mu2 = a * a + bb * c;
        let dir = null;
        if (mu2 > 0) {
          const mu = Math.sqrt(mu2);                                                   // unstable eigenvalue +mu (outgoing)
          let vx, vy;
          if (Math.abs(bb) > Math.abs(c)) { vx = bb; vy = mu - a; } else { vx = mu - d; vy = c; }
          const m = Math.hypot(vx, vy) || 1; dir = [vx / m, vy / m];
        }
        found.push({ x, y, saddle: !!dir, dir });
      }
    }
    return found;
  }

  // ---------------------------------------------------------------------------
  // Bodies = closed dividing streamlines
  // ---------------------------------------------------------------------------
  /**
   * Trace the outgoing branches of every saddle-type stagnation point and keep the ones that close
   * (two branches from the same point ending at the same other stagnation point, or one branch that
   * returns to its own start). Returns [{x[], y[], bbox}] polygons.
   */
  function findBodies(vel, b, opt = {}) {
    const stag = findStagnation(vel, b, opt).filter((p) => p.saddle);
    if (!stag.length) return { stag: [], bodies: [], branches: [] };
    const L = Math.max(b.xmax - b.xmin, b.ymax - b.ymin), ds = 0.004 * L, eps = 0.002 * L, rNear = 0.02 * L;
    const ext = { xmin: b.xmin - L, xmax: b.xmax + L, ymin: b.ymin - L, ymax: b.ymax + L };
    const branches = [];                                         // {from, to, x[], y[]}
    stag.forEach((s, si) => {
      for (const sg of [1, -1]) {
        const x0 = s.x + sg * eps * s.dir[0], y0 = s.y + sg * eps * s.dir[1];
        let hit = -1, travelled = 0, n = 0;
        const tr = Aero.Streamlines.trace(vel, x0, y0, {
          ds, maxSteps: 6000, bounds: ext,
          stop: (x, y) => {
            n++; travelled = n * ds;
            for (let k = 0; k < stag.length; k++) {
              if (Math.hypot(stag[k].x - x, stag[k].y - y) < rNear && (k !== si || travelled > 4 * rNear)) { hit = k; return true; }
            }
            return false;
          },
        });
        branches.push({ from: si, to: hit, x: tr.x, y: tr.y });
      }
    });
    const bodies = [];
    stag.forEach((s, si) => {
      const mine = branches.filter((br) => br.from === si && br.to >= 0);
      const t = stag[si];
      // one branch returning to its own start: a loop around something
      for (const br of mine) if (br.to === si) bodies.push(makePoly(br.x.concat([s.x]), br.y.concat([s.y])));
      // two branches arriving at the same OTHER stagnation point
      if (mine.length === 2 && mine[0].to === mine[1].to && mine[0].to !== si) {
        const to = stag[mine[0].to];
        // each of the two stagnation points finds the same body; keep it once (from the lower index)
        if (si < mine[0].to) {
          const xs = [s.x].concat(mine[0].x, [to.x], mine[1].x.slice().reverse()), ys = [s.y].concat(mine[0].y, [to.y], mine[1].y.slice().reverse());
          bodies.push(makePoly(xs, ys));
        }
      }
    });
    return { stag, bodies, branches };
  }

  // ---------------------------------------------------------------------------
  // Evenly spaced streamlines
  // ---------------------------------------------------------------------------
  /**
   * @param vel   velocity function
   * @param b     window {xmin,xmax,ymin,ymax}
   * @param o     {dsep (separation, world units), ds (step), maxLines=700, maxSteps=1500,
   *               blocked:(x,y)=>bool (e.g. inside a body), sing:[{x,y}] points to stop at}
   * @returns [{x[], y[]}] each in FLOW order (so arrows can be drawn from the point order)
   */
  function evenStreamlines(vel, b, o) {
    const dsep = o.dsep, dtest = 0.5 * dsep, ds = o.ds || dsep / 4, maxSteps = o.maxSteps || 1500, maxLines = o.maxLines || 700;
    const blocked = o.blocked || (() => false), sing = o.sing || [];
    const cell = dsep, grid = new Map(), K0 = Math.ceil((2 * dtest) / ds) + 2;
    const key = (i, j) => (i + 100000) * 200003 + (j + 100000);
    const lines = [];
    const add = (x, y, id, dir, k) => {
      const i = Math.floor(x / cell), j = Math.floor(y / cell), kk = key(i, j);
      let a = grid.get(kk); if (!a) grid.set(kk, (a = []));
      a.push(x, y, id, dir, k);
    };
    // is any sample closer than r?  (own-line samples are skipped when they are "recent")
    const tooClose = (x, y, r, id, dir, k) => {
      const i0 = Math.floor(x / cell), j0 = Math.floor(y / cell), r2 = r * r;
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
        const a = grid.get(key(i, j)); if (!a) continue;
        for (let m = 0; m < a.length; m += 5) {
          const dx = a[m] - x, dy = a[m + 1] - y;
          if (dx * dx + dy * dy < r2) {
            if (a[m + 2] === id) {                                   // same line: ignore the part we just came from
              if (a[m + 3] === dir && k - a[m + 4] < K0) continue;
              if (a[m + 3] !== dir && a[m + 4] < K0 && k < 3 * K0) continue;
            }
            return true;
          }
        }
      }
      return false;
    };
    const inWin = (x, y) => x >= b.xmin && x <= b.xmax && y >= b.ymin && y <= b.ymax;
    const nearSing = (x, y) => { for (const s of sing) if (Math.hypot(s.x - x, s.y - y) < 0.35 * dsep) return true; return false; };

    function growLine(x0, y0) {
      const id = lines.length;
      add(x0, y0, id, 0, 0);
      const halves = [];
      for (const dir of [1, -1]) {
        let k = 0;
        const tr = Aero.Streamlines.trace(vel, x0, y0, {
          ds, maxSteps, direction: dir, bounds: b,
          stop: (x, y) => {
            k++;
            if (!inWin(x, y) || blocked(x, y) || nearSing(x, y) || tooClose(x, y, dtest, id, dir, k)) return true;
            add(x, y, id, dir, k);
            return false;
          },
        });
        halves.push(tr);
      }
      const fwd = halves[0], bwd = halves[1];
      const xs = bwd.x.slice(1).reverse().concat(fwd.x), ys = bwd.y.slice(1).reverse().concat(fwd.y);
      return { x: xs, y: ys };
    }
    const seedOK = (x, y) => inWin(x, y) && !blocked(x, y) && !nearSing(x, y) && !tooClose(x, y, 0.999 * dsep, -1, 0, 1e9);

    function process(first) {
      if (!seedOK(first[0], first[1])) return;
      lines.push(growLine(first[0], first[1]));
      for (let qi = lines.length - 1; qi < lines.length && lines.length < maxLines; qi++) {
        const L = lines[qi], stride = Math.max(1, Math.round(dsep / ds));
        for (let p = 0; p < L.x.length && lines.length < maxLines; p += stride) {
          const q = Math.min(p + 1, L.x.length - 1), tx = L.x[q] - L.x[Math.max(p - 1, 0)], ty = L.y[q] - L.y[Math.max(p - 1, 0)], m = Math.hypot(tx, ty);
          if (!(m > 0)) continue;
          for (const sg of [1, -1]) {
            const sx = L.x[p] - (sg * dsep * ty) / m, sy = L.y[p] + (sg * dsep * tx) / m;
            if (seedOK(sx, sy)) lines.push(growLine(sx, sy));
          }
        }
      }
    }
    // fill gaps: start from a coarse grid too, so disconnected regions are covered
    process([(b.xmin + b.xmax) / 2 + 0.013 * dsep, (b.ymin + b.ymax) / 2 + 0.011 * dsep]);
    const gx = Math.max(3, Math.round((b.xmax - b.xmin) / (8 * dsep))), gy = Math.max(3, Math.round((b.ymax - b.ymin) / (8 * dsep)));
    for (let i = 0; i <= gx && lines.length < maxLines; i++) for (let j = 0; j <= gy && lines.length < maxLines; j++) {
      process([b.xmin + ((b.xmax - b.xmin) * (i + 0.37)) / (gx + 1), b.ymin + ((b.ymax - b.ymin) * (j + 0.41)) / (gy + 1)]);
    }
    return lines.filter((l) => l.x.length > 2);
  }

  UI.inPolygon = inPolygon; UI.findStagnation = findStagnation; UI.findBodies = findBodies; UI.evenStreamlines = evenStreamlines;
})(typeof globalThis !== 'undefined' ? globalThis : window);
