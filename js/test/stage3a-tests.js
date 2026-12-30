/* ============================================================================
 * stage3a-tests.js -- tests for the constant-strength SOURCE panel method
 * No DOM access. Aero.runStage3aTests() -> array of
 *   { group, name, ref, pass, expected, actual }
 * with an extra property .convergence (rows for the harness table).
 *
 * Exact references available for a non-lifting closed body:
 *   - circle:   Cp = 1 - 4 sin^2(theta - alpha),  source density lambda = -2V cos(theta - alpha)
 *   - ellipse:  surface speed  Vt/V = (1+k)|sin phi| / sqrt(sin^2 phi + k^2 cos^2 phi),  k = b/a
 *               (flow along the major axis); for flow along the minor axis swap
 *               roles:  (1+1/k)|cos phi| / sqrt(cos^2 phi + sin^2 phi / k^2)
 *   Discretization error is expected to be SECOND order in panel size.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, TWO_PI = 2 * Math.PI;

  Aero.runStage3aTests = function () {
    const P = Aero.Panels, results = [];
    results.convergence = [];
    const add = (group, name, ref, pass, expected, actual) =>
      results.push({ group, name, ref, pass: !!pass, expected: String(expected), actual: String(actual) });
    const fmt = (v) => (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5)) ? v.toExponential(4) : v.toFixed(6);
    function scalar(g, n, ref, actual, expected, tol = 1e-12) {
      const err = Math.abs(actual - expected);
      add(g, n, ref, err <= tol * Math.max(1, Math.abs(expected)), fmt(expected), `${fmt(actual)}  (err ${err.toExponential(1)})`);
    }
    function sweep(g, n, ref, maxErr, tol, expectedText) {
      add(g, n, ref, maxErr <= tol, expectedText || `max error <= ${tol}`, `max error = ${maxErr.toExponential(2)}`);
    }

    // ---- exact answers ------------------------------------------------------
    const cylCp = (th, alpha) => 1 - 4 * Math.sin(th - alpha) ** 2;
    const ellCpAlongA = (phi, k) => { const r = (1 + k) * Math.abs(Math.sin(phi)) / Math.hypot(Math.sin(phi), k * Math.cos(phi)); return 1 - r * r; };
    const ellCpAlongB = (phi, k) => { const r = (1 + 1 / k) * Math.abs(Math.cos(phi)) / Math.hypot(Math.cos(phi), Math.sin(phi) / k); return 1 - r * r; };
    const maxCylCpErr = (N, R, V, alpha) => {
      const sol = P.solveSource(P.circle(R, N), { V, alpha }), g = sol.geom; let e = 0;
      for (let i = 0; i < N; i++) e = Math.max(e, Math.abs(sol.Cp[i] - cylCp(Math.atan2(g.yc[i], g.xc[i]), alpha)));
      return e;
    };
    const maxEllCpErr = (N, a, b, alongA) => {
      const sol = P.solveSource(P.ellipse(a, b, N), { V: 1, alpha: alongA ? 0 : Math.PI / 2 }), g = sol.geom; let e = 0;
      for (let i = 0; i < N; i++) {
        const phi = Math.atan2(g.yc[i] / b, g.xc[i] / a);
        e = Math.max(e, Math.abs(sol.Cp[i] - (alongA ? ellCpAlongA(phi, b / a) : ellCpAlongB(phi, b / a))));
      }
      return e;
    };

    // ========================================================================
    // G. Linear solver
    // ========================================================================
    {
      const g = 'G. Linear solver';
      const x = Aero.Linalg.solve([2, 1, -1, -3, -1, 2, -2, 1, 2], [8, -11, -3], 3);
      sweep(g, 'textbook 3x3 system -> (2, 3, -1)', 'Gauss elimination', Math.max(Math.abs(x[0] - 2), Math.abs(x[1] - 3), Math.abs(x[2] + 1)), 1e-13);
      const y = Aero.Linalg.solve([0, 1, 1, 0], [3, 4], 2);
      sweep(g, 'zero on the diagonal needs pivoting: [[0,1],[1,0]] x = (3,4) -> (4,3)', 'partial pivoting', Math.max(Math.abs(y[0] - 4), Math.abs(y[1] - 3)), 1e-14);
      const n = 40, A = new Float64Array(n * n), b = new Float64Array(n); let seed = 12345;
      const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) - 0.5;
      for (let i = 0; i < n * n; i++) A[i] = rnd();
      for (let i = 0; i < n; i++) { A[i * n + i] += 3; b[i] = rnd(); }
      const z = Aero.Linalg.solve(A, b, n); let res = 0;
      for (let i = 0; i < n; i++) { let s = -b[i]; for (let j = 0; j < n; j++) s += A[i * n + j] * z[j]; res = Math.max(res, Math.abs(s)); }
      sweep(g, '40x40 pseudo-random system: residual |Ax - b|', 'back-substitution', res, 1e-12);
      let threw = false; try { Aero.Linalg.solve([1, 2, 2, 4], [1, 1], 2); } catch (e) { threw = true; }
      add(g, 'singular matrix [[1,2],[2,4]] throws', 'robustness', threw, 'throws', threw ? 'throws' : 'returned');
    }

    // ========================================================================
    // H. Geometry
    // ========================================================================
    {
      const g = 'H. Panel geometry';
      const ref = 'conventions in panels.js header (clockwise, outward normal n = (-ty, tx))';
      const R = 2, N = 8, geo = P.circle(R, N);
      let eLen = 0, eDot = 0, eOut = 0, eUnit = 0, eRH = 0;
      for (let j = 0; j < N; j++) {
        eLen = Math.max(eLen, Math.abs(geo.s[j] - 2 * R * Math.sin(Math.PI / N)));
        eDot = Math.max(eDot, Math.abs(geo.tx[j] * geo.nx[j] + geo.ty[j] * geo.ny[j]));
        eUnit = Math.max(eUnit, Math.abs(Math.hypot(geo.nx[j], geo.ny[j]) - 1));
        // outward: normal parallel to the vector from the centre to the control point
        eOut = Math.max(eOut, Math.abs(geo.nx[j] * geo.yc[j] - geo.ny[j] * geo.xc[j]) / Math.hypot(geo.xc[j], geo.yc[j]));
        if (geo.nx[j] * geo.xc[j] + geo.ny[j] * geo.yc[j] <= 0) eOut = 1;
        eRH = Math.max(eRH, Math.abs(geo.tx[j] * geo.ny[j] - geo.ty[j] * geo.nx[j] - 1));  // t x n = +1 (right-handed)
      }
      sweep(g, 'octagon in circle R=2: panel length = 2R sin(pi/N)', ref, eLen, 1e-14);
      sweep(g, 'tangent . normal = 0 and |n| = 1', ref, Math.max(eDot, eUnit), 1e-14);
      sweep(g, 'normals point OUT of the body (parallel to centre -> control point)', ref, eOut, 1e-14);
      sweep(g, '(t, n) is right-handed: tx*ny - ty*nx = 1', ref, eRH, 1e-14);
      scalar(g, 'polygon area of the N=8 inscribed octagon = (N/2) R^2 sin(2pi/N)', 'shoelace formula', geo.area, (N / 2) * R * R * Math.sin(TWO_PI / N), 1e-13);
      add(g, 'circle() is clockwise already (reversed = false)', ref, geo.reversed === false, 'false', geo.reversed);
      // counter-clockwise input must be flipped to the same geometry
      const xs = [], ys = [];
      for (let k = 0; k < N; k++) { xs.push(R * Math.cos(TWO_PI * k / N)); ys.push(R * Math.sin(TWO_PI * k / N)); }
      const ccw = P.fromVertices(xs, ys);
      let eN = 0; for (let j = 0; j < N; j++) eN = Math.max(eN, Math.abs(ccw.nx[j] * ccw.xc[j] + ccw.ny[j] * ccw.yc[j] - R * Math.cos(Math.PI / N)));
      add(g, 'counter-clockwise input is detected and reversed', ref, ccw.reversed === true, 'reversed = true', ccw.reversed);
      sweep(g, '...and its normals still point outward (n.rc = R cos(pi/N))', ref, eN, 1e-13);
      add(g, 'contains(): centre inside, point at 2R outside', 'ray casting', geo.contains(0, 0) && !geo.contains(2 * R, 0) && geo.contains(0.9 * R, 0) && !geo.contains(0, 1.1 * R), 'true', 'see test');
      let threw = false; try { P.fromVertices([0, 1, 2], [0, 0, 0]); } catch (e) { threw = true; }
      add(g, 'degenerate (zero-area) polygon throws', 'robustness', threw, 'throws', threw ? 'throws' : 'accepted');
      const ell = P.ellipse(2, 0.5, 200);
      scalar(g, 'ellipse(2,0.5,200): polygon area ~ pi a b (inscribed, so slightly smaller)', 'ellipse area', ell.area, Math.PI, 2e-4);
    }

    // ========================================================================
    // I. One source panel: closed form vs brute-force numerical integration
    // ========================================================================
    {
      const g = 'I. Single-panel influence (closed form)';
      const ref = 'Anderson, source panel: integral of point-source velocities along the panel';
      const tri = P.fromVertices([1, 4, 2], [2, 1, -1]);       // use it as a source of an arbitrarily oriented panel
      const j = 0, lam = 3.7;
      const A = [tri.x[j], tri.y[j]], B = [tri.x[j + 1], tri.y[j + 1]];
      const numeric = (x, y) => {                              // sum of 20000 point sources
        const M = 20000; let u = 0, v = 0;
        for (let k = 0; k < M; k++) {
          const f = (k + 0.5) / M, px = A[0] + f * (B[0] - A[0]), py = A[1] + f * (B[1] - A[1]);
          const dx = x - px, dy = y - py, r2 = dx * dx + dy * dy, w = (lam * tri.s[j]) / (M * TWO_PI * r2);
          u += w * dx; v += w * dy;
        }
        return { u, v };
      };
      let e = 0;
      const pts = [[2.5, 2.2], [2.5, 0.2], [-1, 3], [6, 0], [0.2, 1.5], [3.1, 1.4], [3, 1.6], [1.5, 1.9]];
      for (const [x, y] of pts) {
        const a = P.panelVelocity(tri, j, lam, x, y), b = numeric(x, y);
        e = Math.max(e, Math.abs(a.u - b.u), Math.abs(a.v - b.v));
      }
      sweep(g, '8 field points (both sides, beyond both ends, near the panel): closed form vs 20000-source quadrature', ref, e, 1e-5);
      // jump of the normal velocity across the sheet
      const mx = 0.5 * (A[0] + B[0]), my = 0.5 * (A[1] + B[1]), d = 1e-7;
      const wOut = P.panelVelocity(tri, j, lam, mx + d * tri.nx[j], my + d * tri.ny[j]);
      const wIn = P.panelVelocity(tri, j, lam, mx - d * tri.nx[j], my - d * tri.ny[j]);
      scalar(g, 'normal velocity just OUTSIDE the sheet = +lambda/2', 'jump condition, source sheet', wOut.u * tri.nx[j] + wOut.v * tri.ny[j], lam / 2, 1e-6);
      scalar(g, 'normal velocity just INSIDE the sheet = -lambda/2', 'jump condition, source sheet', wIn.u * tri.nx[j] + wIn.v * tri.ny[j], -lam / 2, 1e-6);
      scalar(g, 'tangential velocity at the panel midpoint = 0 (symmetry)', 'u_xi = 0 at xi = s/2', wOut.u * tri.tx[j] + wOut.v * tri.ty[j], 0, 1e-6);
      // far field looks like a point source of strength lam*s
      const wf = P.panelVelocity(tri, j, lam, mx + 500, my), Q = lam * tri.s[j];
      scalar(g, 'far field (500 away) behaves like a point source of strength lambda*s', 'Vr = Q/(2 pi r)', wf.u, Q / (TWO_PI * 500), 1e-6);
      const wEnd = P.panelVelocity(tri, j, lam, A[0], A[1]);
      add(g, 'at a panel end point the result is NaN (log singularity), not Infinity', 'numerical guard', Number.isNaN(wEnd.u), 'NaN', wEnd.u);
    }

    // ========================================================================
    // J. Circle by source panels: V = 25, R = 1.5, alpha = 0.3 rad
    //    NOTE on symmetry: a REGULAR N-gon is so symmetric that its Cp at the control points
    //    equals the exact circle result to rounding error, for every N (measured: ~1e-14).
    //    That is a property of the regular polygon, NOT evidence of general accuracy, so
    //    convergence is measured on a circle with UNEVEN vertex spacing (below).
    //    Likewise sum(lambda*s) and the pressure force vanish identically for any
    //    centrally symmetric body, so they are tested on an asymmetric body in group M.
    // ========================================================================
    {
      const V = 25, R = 1.5, alpha = 0.3, N = 100, g = 'J. Circle by source panels (regular N = 100, alpha = 0.3 rad)';
      const sol = P.solveSource(P.circle(R, N), { V, alpha }), geo = sol.geom, cyl = Aero.Presets.cylinder({ V, R });
      const ref = 'Cp = 1 - 4 sin^2(theta - alpha) (Anderson, nonlifting cylinder)';
      let eCp = 0, eN = 0, eT = 0;
      for (let i = 0; i < N; i++) {
        const th = Math.atan2(geo.yc[i], geo.xc[i]);
        eCp = Math.max(eCp, Math.abs(sol.Cp[i] - cylCp(th, alpha)));
        const w = sol.velocity(geo.xc[i], geo.yc[i]);
        eN = Math.max(eN, Math.abs(w.u * geo.nx[i] + w.v * geo.ny[i]));
        eT = Math.max(eT, Math.abs(w.u * geo.tx[i] + w.v * geo.ty[i] - sol.Vt[i]));
      }
      sweep(g, 'Cp at the control points vs exact (regular polygon: exact to rounding, a symmetry property)', ref, eCp, 1e-10);
      sweep(g, 'no penetration: velocity() . n = 0 at every control point (independent code path)', 'boundary condition', eN / V, 1e-11);
      sweep(g, 'velocity() . t equals the Vt used for Cp (two code paths agree)', 'consistency', eT / V, 1e-11);
      // source density: first-order accurate (observed), larger error than Cp
      const lamErr = (n) => { const s = P.solveSource(P.circle(R, n), { V, alpha }); let e = 0;
        for (let i = 0; i < n; i++) e = Math.max(e, Math.abs(s.lambda[i] - (-2 * V * Math.cos(Math.atan2(s.geom.yc[i], s.geom.xc[i]) - alpha)))); return e / (2 * V); };
      const le = [100, 200, 400].map(lamErr);
      sweep(g, 'source density: max |lambda + 2V cos(theta - alpha)| / 2V <= 2/N at N = 100', 'derived exact sheet strength -2V cos(theta - alpha); error observed ~1.4/N', le[0], 2 / 100);
      const lo = [Math.log2(le[0] / le[1]), Math.log2(le[1] / le[2])];
      add(g, 'lambda error is FIRST order: halves when N doubles (N = 100, 200, 400)', 'observed behaviour of constant-strength panels (cause not derived here)', lo.every((o) => o > 0.8 && o < 1.3), 'order in (0.8, 1.3)', lo.map((o) => o.toFixed(2)).join(', ') + '  errors ' + le.map((e) => e.toExponential(2)).join(', '));
      // whole-field accuracy: velocity away from the body vs the exact flow. The exact flow for a
      // freestream at angle alpha is the alpha = 0 solution rotated by alpha.
      let eF = 0;
      const c = Math.cos(alpha), s = Math.sin(alpha);
      for (const [x, y] of [[2.2, 0.3], [-3, 1], [0.5, 2.5], [4, -4], [-6, 0.2], [0, -2.1]]) {
        const ex = Aero.Flow.velocity(cyl, c * x + s * y, -s * x + c * y);         // evaluate at the un-rotated point
        const exu = c * ex.u - s * ex.v, exv = s * ex.u + c * ex.v;                  // rotate the velocity back
        const pa = sol.velocity(x, y);
        eF = Math.max(eF, Math.hypot(pa.u - exu, pa.v - exv) / V);
      }
      sweep(g, 'velocity field at 6 off-body points (r = 1.4R to 4R) vs exact doublet+uniform flow, N = 100', 'FIRST-order accurate: error ~ (R/r)^2 * 1.4/N (a dipole-strength error); measured 6.8e-3', eF, 1e-2);
      const fe = (n) => { const q = P.solveSource(P.circle(1, n), { V: 1, alpha: 0 }).velocity(1.4, 0), x = Aero.Flow.velocity(Aero.Presets.cylinder({ V: 1, R: 1 }), 1.4, 0); return Math.hypot(q.u - x.u, q.v - x.v); };
      const fo = [fe(100), fe(200), fe(400)], ford = [Math.log2(fo[0] / fo[1]), Math.log2(fo[1] / fo[2])];
      add(g, 'off-body velocity error at r = 1.4R halves when N doubles (first order, N = 100, 200, 400)', 'observed; consistent with the first-order lambda error', ford.every((o) => o > 0.8 && o < 1.3), 'order in (0.8, 1.3)', ford.map((o) => o.toFixed(2)).join(', ') + '  errors ' + fo.map((e) => e.toExponential(2)).join(', '));
    }
    {
      const V = 25, R = 1.5, alpha = 0.3, g = 'J2. Circle with UNEVEN panel spacing (breaks the regular-polygon symmetry)';
      const irr = (n) => { const xs = [], ys = [];
        for (let k = 0; k < n; k++) { const t = -TWO_PI * (k / n + (0.35 * Math.sin(TWO_PI * k / n) + 0.15 * Math.sin(6 * Math.PI * k / n)) / n); xs.push(R * Math.cos(t)); ys.push(R * Math.sin(t)); }
        return P.fromVertices(xs, ys); };
      const err = (n) => { const s = P.solveSource(irr(n), { V, alpha }); let e = 0;
        for (let i = 0; i < n; i++) e = Math.max(e, Math.abs(s.Cp[i] - cylCp(Math.atan2(s.geom.yc[i], s.geom.xc[i]), alpha))); return e; };
      const Ns = [20, 40, 80, 160], errs = Ns.map(err), orders = errs.slice(1).map((e, i) => Math.log2(errs[i] / e));
      Ns.forEach((n, i) => results.convergence.push({ body: 'circle, uneven spacing', N: n, err: errs[i], order: i ? orders[i - 1] : NaN }));
      add(g, 'max Cp error decreases as N = 20, 40, 80, 160', 'convergence', errs.every((e, i) => !i || e < errs[i - 1]), 'monotone decreasing', errs.map((e) => e.toExponential(2)).join(', '));
      add(g, 'observed convergence order >= 1.8 for every doubling', 'second-order scheme (~2 expected)', orders.every((o) => o >= 1.8), '>= 1.8', orders.map((o) => o.toFixed(2)).join(', '));
      sweep(g, 'error at N = 160 is below 1e-3', 'measured 4.9e-4', errs[3], 1e-3);
    }

    // ========================================================================
    // K. Ellipse a = 2, b = 0.5 (exact solution known; non-circular, non-uniform panels)
    // ========================================================================
    {
      const g = 'K. Ellipse a=2, b=0.5 by source panels';
      const a = 2, b = 0.5, k = b / a;
      const refA = 'exact ellipse: Vt/V = (1+b/a)|sin phi|/sqrt(sin^2 phi + (b/a)^2 cos^2 phi)';
      const refB = 'exact ellipse, flow along minor axis: (1+a/b)|cos phi|/sqrt(cos^2 phi + (a/b)^2 sin^2 phi)  [Joukowski map, derived]';
      const NsA = [40, 80, 160, 320], NsB = [40, 80, 160, 320];
      const eAs = NsA.map((n) => maxEllCpErr(n, a, b, true)), eBs = NsB.map((n) => maxEllCpErr(n, a, b, false));
      NsA.forEach((n, i) => results.convergence.push({ body: 'ellipse a=2,b=0.5, flow along major axis', N: n, err: eAs[i], order: i ? Math.log2(eAs[i - 1] / eAs[i]) : NaN }));
      NsB.forEach((n, i) => results.convergence.push({ body: 'ellipse a=2,b=0.5, flow along minor axis (Cp reaches -24)', N: n, err: eBs[i], order: i ? Math.log2(eBs[i - 1] / eBs[i]) : NaN }));
      for (const [lab, errs, ref] of [['major axis (alpha = 0)', eAs, refA], ['minor axis (alpha = 90 deg)', eBs, refB]]) {
        const orders = errs.slice(1).map((e, i) => Math.log2(errs[i] / e));
        add(g, `flow along the ${lab}: max Cp error falls with N = 40..320`, ref, errs.every((e, i) => !i || e < errs[i - 1]), 'monotone decreasing', errs.map((e) => e.toExponential(2)).join(', '));
        add(g, `flow along the ${lab}: observed order >= 1.8 over the last two doublings (N = 80 -> 320)`, 'second-order in the asymptotic range (N = 40 is still under-resolved at the tips)', orders.slice(1).every((o) => o >= 1.8), '>= 1.8', orders.map((o) => o.toFixed(2)).join(', '));
      }
      sweep(g, 'major axis, N = 320: max Cp error <= 3e-4', 'measured 8.5e-5', eAs[3], 3e-4);
      sweep(g, 'minor axis, N = 320: max Cp error <= 1e-2 (Cp itself reaches -24 at the tips)', 'measured value shown', eBs[3], 1e-2);
      const sol = P.solveSource(P.ellipse(a, b, 200), { V: 1, alpha: 0 }); let top = 0, bx = 9;
      for (let i = 0; i < 200; i++) if (sol.geom.yc[i] > 0 && Math.abs(sol.geom.xc[i]) < bx) { bx = Math.abs(sol.geom.xc[i]); top = sol.Vt[i]; }
      scalar(g, 'speed at the top (x ~ 0): V(1 + b/a) = 1.25 V  (flow along the major axis)', 'classic ellipse result', Math.abs(top), 1 + k, 3e-3);
    }

    // ========================================================================
    // M. ASYMMETRIC body: where closure and force errors cannot cancel by symmetry
    // ========================================================================
    {
      const g = 'M. Asymmetric "egg" body: closure and spurious force', alpha = 0.4;
      const egg = (n) => { const xs = [], ys = [];
        for (let k = 0; k < n; k++) { const t = -TWO_PI * k / n, r = 1 + 0.35 * Math.cos(t) + 0.2 * Math.sin(2 * t + 0.5);
          xs.push(r * Math.cos(t) * (1 + 0.3 * Math.sin(t))); ys.push(r * Math.sin(t) * 0.7); }
        return P.fromVertices(xs, ys); };
      const Ns = [40, 80, 160, 320, 640], fs = [], ls = [];
      for (const n of Ns) {
        const geo = egg(n), sol = P.solveSource(geo, { V: 1, alpha }), F = sol.force(); let per = 0;
        for (let j = 0; j < n; j++) per += geo.s[j];
        fs.push(Math.hypot(F.fx, F.fy) / per); ls.push(Math.abs(sol.flux) / per);
      }
      Ns.forEach((n, i) => { results.convergence.push({ body: 'egg: |net pressure force| / perimeter', N: n, err: fs[i], order: i ? Math.log2(fs[i - 1] / fs[i]) : NaN });
        results.convergence.push({ body: 'egg: |sum(lambda s)| / perimeter', N: n, err: ls[i], order: i ? Math.log2(ls[i - 1] / ls[i]) : NaN }); });
      const of = fs.slice(1).map((e, i) => Math.log2(fs[i] / e)), ol = ls.slice(1).map((e, i) => Math.log2(ls[i] / e));
      add(g, 'spurious net force |F|/(q perimeter) is nonzero (the method is not exactly d\'Alembert-consistent)', 'documented limitation', fs[1] > 1e-4, '> 1e-4 at N = 80', fs[1].toExponential(2));
      add(g, 'spurious force decreases with N, order >= 0.8 (first order, observed ~0.9-1.0)', "converges to d'Alembert (F = 0) as N grows", of.every((o) => o >= 0.8), '>= 0.8', of.map((o) => o.toFixed(2)).join(', '));
      add(g, 'net source strength |sum lambda s| decreases with N, order >= 0.8', 'closure of the body', ol.every((o) => o >= 0.8), '>= 0.8', ol.map((o) => o.toFixed(2)).join(', '));
      sweep(g, 'at N = 640: |F|/(q perimeter) <= 2e-4', 'measured 1.0e-4', fs[4], 2e-4);
      sweep(g, 'at N = 640: |sum lambda s|/(V perimeter) <= 5e-4', 'measured 3.0e-4', ls[4], 5e-4);
    }

    // ========================================================================
    // L. Streamline tracer
    // ========================================================================
    {
      const g = 'L. Streamline tracer (RK4)';
      const R = 1, V = 1, cyl = Aero.Presets.cylinder({ V, R });
      const seed = [-4, 0.6], psi0 = Aero.Flow.psi(cyl, seed[0], seed[1]);
      const tr = Aero.Streamlines.trace((x, y) => Aero.Flow.velocity(cyl, x, y), seed[0], seed[1], { ds: 0.01, maxSteps: 2000, bounds: { xmin: -5, xmax: 4, ymin: -5, ymax: 5 } });
      let drift = 0, rmin = Infinity;
      for (let i = 0; i < tr.x.length; i++) { drift = Math.max(drift, Math.abs(Aero.Flow.psi(cyl, tr.x[i], tr.y[i]) - psi0)); rmin = Math.min(rmin, Math.hypot(tr.x[i], tr.y[i])); }
      sweep(g, 'analytic cylinder flow: psi stays constant along a traced streamline (drift)', 'a streamline is psi = const', drift, 1e-6, 'drift <= 1e-6');
      add(g, 'the traced streamline passes over the cylinder, never inside it', 'surface is a streamline', rmin > R, 'min r > R', rmin.toFixed(5));
      add(g, 'tracing ends at the domain boundary (reason = bounds)', 'termination', tr.reason === 'bounds', 'bounds', tr.reason);
      // same streamline from the 100-panel solution
      const sol = P.solveSource(P.circle(R, 100), { V, alpha: 0 });
      const tp = Aero.Streamlines.trace(sol.velocity, seed[0], seed[1], { ds: 0.01, maxSteps: 2000, bounds: { xmin: -5, xmax: 4, ymin: -5, ymax: 5 }, stop: (x, y) => sol.geom.contains(x, y) });
      add(g, 'panel-method streamline never enters the body polygon', 'no penetration', tp.reason === 'bounds', 'ends at bounds', tp.reason);
      const yEnd = (t) => t.y[t.y.length - 1];
      scalar(g, 'panel streamline vs exact streamline at x = 4: y agrees', 'discretization error only', yEnd(tp), yEnd(tr), 5e-4);
    }

    return results;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
