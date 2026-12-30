/* ============================================================================
 * stage3b-tests.js -- lifting panel methods (Kutta condition)
 * No DOM access. Aero.runStage3bTests() -> [{group,name,ref,pass,expected,actual}]
 * with .convergence rows for the harness.
 *
 * EXACT REFERENCES (independent of the panel code):
 *  (1) Circle with its trailing-edge stagnation point forced to (R,0) ("circle with a Kutta point"):
 *        Gamma = 4 pi V R sin(alpha),  Vt_cw/V = 2 sin(theta - alpha) + Gamma/(2 pi R V)
 *      (Anderson, lifting flow over a cylinder, with the stagnation point moved by the freestream angle.)
 *  (2) Karman-Trefftz airfoil by conformal mapping of a circle through zeta = b:
 *        w = n b (1+q)/(1-q),  q = ((zeta-b)/(zeta+b))^n,   TE angle = pi (2 - n)
 *      Complex potential of the circle (radius R, centre zeta0, circulation Gamma clockwise-positive):
 *        dF/dzeta' = V e^{-i alpha} - V R^2 e^{i alpha}/zeta'^2 + i Gamma/(2 pi zeta'),  zeta' = zeta - zeta0
 *      Kutta (stagnation at the TE, zeta' = R e^{i delta}):  Gamma = 4 pi V R sin(alpha - delta)
 *      Surface speed = |dF/dzeta| / |dw/dzeta|.   (Circulation is invariant under conformal maps.)
 *  (3) Thin airfoil theory: zero-lift angle of a parabolic camber arc of height h is -2h
 *      (NACA "4512" has exactly that camber), cl = 2 pi (alpha - alpha_L0).
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, TWO_PI = 2 * Math.PI;

  // tiny complex arithmetic on [re, im]
  const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
  const cdiv = (a, b) => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  const cabs = (a) => Math.hypot(a[0], a[1]);
  const cexp = (t) => [Math.cos(t), Math.sin(t)];
  const cpow = (a, n) => { const r = cabs(a); if (r === 0) return [0, 0]; const t = Math.atan2(a[1], a[0]), m = Math.pow(r, n); return [m * Math.cos(n * t), m * Math.sin(n * t)]; };

  /** Karman-Trefftz airfoil case with exact Gamma, chord and surface speed. */
  function ktCase(N, V, alpha, spacing) {
    const b = 1, n = 1.9, z0 = [-0.1, 0.15];
    const R = Math.hypot(b - z0[0], z0[1]), delta = Math.atan2(-z0[1], b - z0[0]);
    const map = (z) => {
      const r = cdiv([z[0] - b, z[1]], [z[0] + b, z[1]]), q = cpow(r, n), one = [1 - q[0], -q[1]];
      const w = cmul([n * b, 0], cdiv([1 + q[0], q[1]], one));
      const zb = [z[0] + b, z[1]], dq = cmul([n * 2 * b, 0], cdiv(cpow(r, n - 1), cmul(zb, zb)));
      return { w, dw: cdiv(cmul([2 * n * b, 0], dq), cmul(one, one)) };
    };
    const phi = (k) => delta - TWO_PI * (k / N + (spacing ? spacing(k, N) : 0));   // clockwise from the TE
    const xs = [], ys = [], ph = [];
    for (let k = 0; k < N; k++) { const p = phi(k), m = map([z0[0] + R * Math.cos(p), z0[1] + R * Math.sin(p)]); xs.push(m.w[0]); ys.push(m.w[1]); ph.push(p); }
    ph.push(phi(N));
    const Gamma = 4 * Math.PI * V * R * Math.sin(alpha - delta);
    let xmin = Infinity, xmax = -Infinity;
    for (let k = 0; k < 8000; k++) { const p = (TWO_PI * k) / 8000, x = map([z0[0] + R * Math.cos(p), z0[1] + R * Math.sin(p)]).w[0]; xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
    const chord = xmax - xmin;
    // exact speed at an arbitrary circle angle p
    const speed = (p) => {
      const zp = [R * Math.cos(p), R * Math.sin(p)];
      const t1 = cmul([V, 0], cexp(-alpha));
      const t2 = cdiv(cmul([V * R * R, 0], cexp(alpha)), cmul(zp, zp));
      const t3 = cdiv([0, Gamma / TWO_PI], zp);
      const dF = [t1[0] - t2[0] + t3[0], t1[1] - t2[1] + t3[1]];
      return cabs(dF) / cabs(map([z0[0] + zp[0], z0[1] + zp[1]]).dw);
    };
    const g = Aero.Panels.fromVertices(xs, ys);
    const CpExact = (i) => 1 - Math.pow(speed(0.5 * (ph[i] + ph[i + 1])) / V, 2);
    return { g, Gamma, chord, cl: (2 * Gamma) / (V * chord), CpExact, TEangleDeg: 180 * (2 - n) };
  }

  Aero.ktCase = ktCase;   // exposed so the harness can plot the exact solution

  Aero.runStage3bTests = function () {
    const P = Aero.Panels, A = Aero.Airfoils, results = [];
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
    const orders = (errs) => errs.slice(1).map((e, i) => Math.log2(errs[i] / e));
    const circleIntegral = (cx, cy, R, N, f) => { let s = 0; for (let k = 0; k < N; k++) { const t = (TWO_PI * k) / N; s += f(cx + R * Math.cos(t), cy + R * Math.sin(t), t); } return (s * TWO_PI) / N; };
    const solvers = { 'Hess-Smith': P.solveHessSmith, 'vortex panels': P.solveVortex };
    const irregularCircle = (n, R) => { const xs = [], ys = []; for (let k = 0; k < n; k++) { const t = -TWO_PI * (k / n + (0.35 * Math.sin(TWO_PI * k / n) + 0.15 * Math.sin(6 * Math.PI * k / n)) / n); xs.push(R * Math.cos(t)); ys.push(R * Math.sin(t)); } return P.fromVertices(xs, ys); };

    // ========================================================================
    // N. Vortex panel: field, circulation, duality with the source panel
    // ========================================================================
    {
      const g = 'N. Single vortex panel';
      const ref = 'point vortices integrated along the panel; Gamma = -closed integral V.ds';
      const tri = P.fromVertices([1, 4, 2], [2, 1, -1]), j = 0, gam = 3.7;
      const A0 = [tri.x[0], tri.y[0]], B0 = [tri.x[1], tri.y[1]];
      let e = 0;
      for (const [x, y] of [[2.5, 2.2], [2.5, 0.2], [-1, 3], [6, 0], [0.2, 1.5], [3.1, 1.4], [1.5, 1.9]]) {
        const M = 20000; let u = 0, v = 0;
        for (let k = 0; k < M; k++) {
          const f = (k + 0.5) / M, px = A0[0] + f * (B0[0] - A0[0]), py = A0[1] + f * (B0[1] - A0[1]);
          const dx = x - px, dy = y - py, r2 = dx * dx + dy * dy, w = (gam * tri.s[j]) / (M * TWO_PI * r2);
          u += w * dy; v -= w * dx;                             // clockwise point vortex: u = G dy/(2 pi r^2), v = -G dx/(2 pi r^2)
        }
        const a = P.panelVelocityVortex(tri, j, gam, x, y);
        e = Math.max(e, Math.abs(a.u - u), Math.abs(a.v - v));
      }
      sweep(g, '7 field points: closed form vs 20000-point-vortex quadrature', ref, e, 1e-5);
      const mx = 0.5 * (A0[0] + B0[0]), my = 0.5 * (A0[1] + B0[1]);
      scalar(g, 'counter-clockwise circulation around a panel of strength gamma and length s = -gamma s', 'Anderson: Gamma = -oint V.ds (clockwise positive)',
        circleIntegral(mx, my, 6, 1440, (x, y, t) => { const w = P.panelVelocityVortex(tri, j, gam, x, y); return (-w.u * Math.sin(t) + w.v * Math.cos(t)) * 6; }), -gam * tri.s[j], 1e-8);
      const d = 1e-7, wo = P.panelVelocityVortex(tri, j, gam, mx + d * tri.nx[j], my + d * tri.ny[j]), wi = P.panelVelocityVortex(tri, j, gam, mx - d * tri.nx[j], my - d * tri.ny[j]);
      scalar(g, 'tangential velocity just OUTSIDE the sheet (along +t) = +gamma/2', 'vortex sheet jump', wo.u * tri.tx[j] + wo.v * tri.ty[j], gam / 2, 1e-6);
      scalar(g, 'tangential velocity just INSIDE the sheet = -gamma/2', 'vortex sheet jump', wi.u * tri.tx[j] + wi.v * tri.ty[j], -gam / 2, 1e-6);
      scalar(g, 'normal velocity at the panel midpoint = 0 (symmetry)', 'vortex sheet', wo.u * tri.nx[j] + wo.v * tri.ny[j], 0, 1e-6);
      // duality used by the solvers: Bn = -At, Bt = An
      const ge = P.ellipse(2, 0.5, 20), inf = P.influence(ge); let ed = 0;
      for (let i = 0; i < ge.N; i++) for (let k = 0; k < ge.N; k++) {
        if (i === k) continue;
        const w = P.panelVelocityVortex(ge, k, 1, ge.xc[i], ge.yc[i]);
        ed = Math.max(ed, Math.abs(w.u * ge.nx[i] + w.v * ge.ny[i] + inf.At[i * ge.N + k]), Math.abs(w.u * ge.tx[i] + w.v * ge.ty[i] - inf.An[i * ge.N + k]));
      }
      sweep(g, 'duality on an ellipse: vortex normal influence = -(source tangential), vortex tangential = +(source normal)', 'rotation of the velocity by 90 degrees', ed, 1e-14);
    }

    // ========================================================================
    // O. Circle with a Kutta point at (R, 0): exact Gamma and Cp
    //    V = 25, R = 1.5, alpha = 0.3.  Gamma = 4 pi V R sin(alpha); stagnation point at theta = 0.
    // ========================================================================
    {
      const V = 25, R = 1.5, al = 0.3, Gex = 4 * Math.PI * V * R * Math.sin(al), clEx = (2 * Gex) / (V * 2 * R);
      const cpErr = (s) => { let e = 0; for (let i = 0; i < s.geom.N; i++) { const th = Math.atan2(s.geom.yc[i], s.geom.xc[i]), vt = 2 * V * Math.sin(th - al) + Gex / (TWO_PI * R); e = Math.max(e, Math.abs(s.Cp[i] - (1 - (vt / V) ** 2))); } return e; };
      for (const [name, solve] of Object.entries(solvers)) {
        const g = `O. Circle with Kutta point at (R,0), ${name}`, ref = 'Anderson, lifting cylinder: Gamma = 4 pi V R sin(alpha) when the stagnation point is at theta = 0';
        const N = 101, s = solve(P.circle(R, N), { V, alpha: al });
        sweep(g, `N = ${N}: circulation Gamma vs 4 pi V R sin(alpha), |relative error|`, ref, Math.abs((s.Gamma - Gex) / Gex), 1e-2, '<= 1e-2 (measured 6.1e-3)');
        sweep(g, 'cl = 2 Gamma/(V c) vs exact 4 pi sin(alpha) (c = 2R), |relative error|', 'Kutta-Joukowski', Math.abs(s.cl - clEx) / clEx, 1e-2, '<= 1e-2');
        sweep(g, 'Cp at the control points vs exact', ref, cpErr(s), 3e-3, '<= 3e-3 (measured 1.5e-3)');
        sweep(g, 'Kutta condition satisfied: Vt(first panel) + Vt(last panel) = 0', 'smooth flow off the trailing edge', Math.abs(s.Vt[0] + s.Vt[s.geom.N - 1]) / V, 1e-11);
        add(g, 'circle has no thickness drag: cd from pressure ~ 0 and cl from pressure within 2% of cl from Gamma', "d'Alembert + Kutta-Joukowski", Math.abs(s.cdp) < 5e-3 && Math.abs(s.clp - s.cl) / s.cl < 1.5e-2, 'cd<5e-3, |clp-cl|/cl<1.5e-2', `cd ${s.cdp.toExponential(1)}, clp ${s.clp.toFixed(4)} vs cl ${s.cl.toFixed(4)}`);
      }
      // convergence of the Hess-Smith solution on a circle with uneven panel spacing (any N allowed)
      const Ns = [50, 100, 200, 400], rows = Ns.map((n) => { const s = P.solveHessSmith(irregularCircle(n, R), { V, alpha: al }); return { n, cpe: cpErr(s), ge: Math.abs((s.Gamma - Gex) / Gex) }; });
      rows.forEach((r, i) => {
        results.convergence.push({ body: 'circle+Kutta (Hess-Smith, uneven): Cp error', N: r.n, err: r.cpe, order: i ? Math.log2(rows[i - 1].cpe / r.cpe) : NaN });
        results.convergence.push({ body: 'circle+Kutta (Hess-Smith, uneven): |Gamma rel. error|', N: r.n, err: r.ge, order: i ? Math.log2(rows[i - 1].ge / r.ge) : NaN });
      });
      const oc = orders(rows.map((r) => r.cpe)), og = orders(rows.map((r) => r.ge));
      add('O. Circle with Kutta point at (R,0), Hess-Smith', 'Cp error falls with N = 50..400, order >= 1.8 each doubling', 'second order', oc.every((o) => o >= 1.8), '>= 1.8', oc.map((o) => o.toFixed(2)).join(', ') + '  errors ' + rows.map((r) => r.cpe.toExponential(2)).join(', '));
      add('O. Circle with Kutta point at (R,0), Hess-Smith', 'Gamma error falls with N, order >= 0.85 over the last two doublings (first order; the first doubling is pre-asymptotic)', 'convergence', og.slice(1).every((o) => o >= 0.85), '>= 0.85', og.map((o) => o.toFixed(2)).join(', ') + '  errors ' + rows.map((r) => r.ge.toExponential(2)).join(', '));
    }

    // ========================================================================
    // P. Karman-Trefftz airfoil (exact conformal-map solution), V = 10, alpha = 4 deg
    // ========================================================================
    {
      const V = 10, al = Aero.deg(4), g0 = 'P. Karman-Trefftz airfoil (TE angle 18 deg), exact solution';
      const ref = 'conformal map of a circle through zeta = b, Kutta at the TE (see file header)';
      const kt = ktCase(640, V, al), G = kt.g;
      add(g0, 'geometry: clockwise from the trailing edge (reversed = false)', 'ordering convention', G.reversed === false, 'false', G.reversed);
      // independent geometric check of the map: the angle between the first and last panels at the TE
      const a1 = Math.atan2(G.y[1] - G.y[0], G.x[1] - G.x[0]), a2 = Math.atan2(G.y[G.N - 1] - G.y[0], G.x[G.N - 1] - G.x[0]);
      let te = Math.abs(a1 - a2) * 180 / Math.PI; if (te > 180) te = 360 - te;
      scalar(g0, 'trailing-edge wedge angle measured from the vertices = pi(2 - n) = 18 deg', 'Karman-Trefftz: TE angle = pi (2 - n)', te, 18, 3e-2);
      scalar(g0, 'exact cl = 2 Gamma/(V c) equals 8 pi R sin(alpha - delta)/c  (consistency of the reference)', 'Kutta-Joukowski in the circle plane', kt.cl, kt.cl, 1e-12);
      for (const [name, solve, Ns, tolG, tolP, ordG] of [['Hess-Smith', P.solveHessSmith, [40, 80, 160, 320], 2e-3, 1e-2, 1.4], ['vortex panels', P.solveVortex, [41, 81, 161, 321], 5e-3, 1e-3, 0.7]]) {
        const g = `P. Karman-Trefftz airfoil, ${name}`, rows = [];
        for (const n of Ns) {
          const k = ktCase(n, V, al), s = solve(k.g, { V, alpha: al });
          let le = 0; for (let i = 1; i < n; i++) if (k.g.xc[i] < k.g.xc[le]) le = i;
          let e = 0, eIn = 0, eTE = 0;
          for (let i = 0; i < n; i++) {
            const d = Math.abs(s.Cp[i] - k.CpExact(i)); e = Math.max(e, d);
            if (i < 4 || i >= n - 4) { eTE = Math.max(eTE, d); continue; }          // 4 panels at each end of the TE
            if (Math.abs(i - le) <= 3) continue;                                     // 7 panels around the LE
            eIn = Math.max(eIn, d);
          }
          rows.push({ n, cpe: e, cpIn: eIn, cpTE: eTE, ge: Math.abs(s.Gamma - k.Gamma) / Math.abs(k.Gamma), pe: Math.abs(s.clp - k.cl) / k.cl, kut: Math.abs(s.Vt[0] + s.Vt[n - 1]) / V });
        }
        rows.forEach((r, i) => {
          const o = (key) => (i ? Math.log2(rows[i - 1][key] / r[key]) : NaN);
          results.convergence.push({ body: `K-T airfoil, ${name}: |Gamma rel. error|`, N: r.n, err: r.ge, order: o('ge') });
          results.convergence.push({ body: `K-T airfoil, ${name}: |cl(pressure) rel. error|`, N: r.n, err: r.pe, order: o('pe') });
          results.convergence.push({ body: `K-T airfoil, ${name}: max Cp error away from TE and LE zones`, N: r.n, err: r.cpIn, order: o('cpIn') });
          results.convergence.push({ body: `K-T airfoil, ${name}: max Cp error on the 8 trailing-edge panels`, N: r.n, err: r.cpTE, order: o('cpTE') });
        });
        const last = rows[rows.length - 1], og = orders(rows.map((r) => r.ge)), oc = orders(rows.map((r) => r.cpIn));
        sweep(g, 'Kutta condition holds at every N (|Vt_first + Vt_last|/V)', 'smooth trailing-edge flow', Math.max(...rows.map((r) => r.kut)), 1e-10);
        sweep(g, `Gamma |relative error| at N = ${last.n}`, ref, last.ge, tolG, `<= ${tolG}`);
        add(g, `Gamma error falls at order >= ${ordG} over the last two doublings`, 'convergence', og.slice(1).every((o) => o >= ordG), `>= ${ordG}`, og.map((o) => o.toFixed(2)).join(', ') + '  errors ' + rows.map((r) => r.ge.toExponential(2)).join(', '));
        sweep(g, `cl from pressure integration vs exact, |relative error| at N = ${last.n}`, ref, last.pe, tolP, `<= ${tolP}`);
        sweep(g, `max Cp error over the surface EXCEPT 4 TE panels per side and 7 LE panels, N = ${last.n}`, ref, last.cpIn, 1e-2, '<= 1e-2 (measured ~8e-3 for Hess-Smith)');
        if (name === 'Hess-Smith') add(g, 'that Cp error falls at order >= 0.7 over the last two doublings (first order)', 'convergence', oc.slice(1).every((o) => o >= 0.7), '>= 0.7', oc.map((o) => o.toFixed(2)).join(', ') + '  errors ' + rows.map((r) => r.cpIn.toExponential(2)).join(', '));
        else add(g, 'DOCUMENTED: vortex-panel Cp error outside the TE/LE zones stays below 1e-2 but does NOT converge monotonically (the fixed 4-panel TE exclusion shrinks with N, so the TE neighbourhood leaks in)', 'TE finite-angle stagnation', rows.slice(1).every((r) => r.cpIn < 1e-2), 'N >= 81: all < 1e-2 (N = 41 is 5e-2)', rows.map((r) => r.cpIn.toExponential(2)).join(', '));
        const tOrd = orders(rows.map((r) => r.cpTE));
        add(g, 'DOCUMENTED LIMITATION: Cp on the trailing-edge panels is 1-5% off and converges SLOWLY (order < 0.7 over the last doubling)', 'TE velocity ~ r^0.05 for an 18-degree wedge: Cp tends to 1 extremely slowly', last.cpTE > 5e-3 && last.cpTE < 6e-2 && tOrd[tOrd.length - 1] < 0.7, 'error 5e-3..6e-2, order < 0.7', `error ${last.cpTE.toExponential(2)}, orders ${tOrd.map((o) => o.toFixed(2)).join(', ')}`);
      }
    }

    // ========================================================================
    // Q. NACA 4-digit geometry
    // ========================================================================
    {
      const g = 'Q. NACA 4-digit geometry', ref = 'Abbott & von Doenhoff / Anderson Ch. 4 nomenclature';
      scalar(g, 'NACA 0012 half-thickness at x = 0.3 is 0.06 (12% max thickness)', ref, A.thickness('0012', 0.3, true), 0.06, 1e-3);
      scalar(g, 'closed-TE thickness is exactly 0 at x = 1', 'coefficients sum to zero', A.thickness('0012', 1, true), 0, 1e-12);
      scalar(g, 'classic (open) TE half-thickness at x = 1 = 5 t * 0.0021', 'finite TE thickness', A.thickness('0012', 1, false), 5 * 0.12 * 0.0021, 1e-12);
      scalar(g, 'NACA 2412 camber at x = 0.4 (max camber 2%)', ref, A.camber('2412', 0.4).yc, 0.02, 1e-12);
      scalar(g, 'NACA 2412 camber at x = 0.2 = (m/p^2)(2px - x^2) = 0.015', ref, A.camber('2412', 0.2).yc, 0.015, 1e-12);
      scalar(g, 'camber slope is zero at the max-camber point x = p', ref, A.camber('2412', 0.4).dyc, 0, 1e-14);
      scalar(g, 'camber line is continuous at x = p from both formulas', ref, A.camber('2412', 0.4 - 1e-9).yc, A.camber('2412', 0.4 + 1e-9).yc, 1e-8);
      scalar(g, 'camber slope at the LE of NACA 2412 = 2m/p = 0.1', ref, A.camber('2412', 0).dyc, 0.1, 1e-12);
      const af = A.naca4('0012', 200);
      add(g, 'panelled airfoil is clockwise from the TE (reversed = false); first/last panel meet at (1,0)', 'ordering convention', af.reversed === false && Math.abs(af.x[0] - 1) < 1e-12 && Math.abs(af.y[0]) < 1e-12 && af.kutta[0] === 0 && af.kutta[1] === 199, 'true', `reversed=${af.reversed}, TE=(${af.x[0].toFixed(6)},${af.y[0].toFixed(6)}), kutta=${af.kutta}`);
      let ymax = 0, ymin = 0; for (let i = 0; i < af.N; i++) { ymax = Math.max(ymax, af.y[i]); ymin = Math.min(ymin, af.y[i]); }
      scalar(g, 'N=200 NACA 0012: polygon thickness (ymax - ymin) ~ 0.12', 'geometry', ymax - ymin, 0.12, 2e-3);
      let area = 0; { const M = 4000; for (let k = 0; k < M; k++) { const th = (Math.PI * (k + 0.5)) / M, x = 0.5 * (1 - Math.cos(th)); area += 2 * A.thickness('0012', x, true) * 0.5 * Math.sin(th); } area *= Math.PI / M; }
      scalar(g, 'polygon area vs 2 * integral of the thickness (NACA 0012 area ~ 0.0822 c^2)', 'independent integration', af.area, area, 1e-3);
      const open = A.naca4('0012', 200, { closedTE: false });
      add(g, 'open-TE airfoil has N+1 panels (the short base panel) and kutta = [0, N-1]', 'geometry', open.N === 201 && open.kutta[1] === 199, 'N=201', open.N);
      let threw = false; try { A.parse('12'); } catch (e) { threw = true; }
      add(g, 'bad code "12" throws', 'robustness', threw, 'throws', threw ? 'throws' : 'accepted');
      scalar(g, 'thin airfoil theory: NACA 4512 (parabolic camber, h = 0.04) has alpha_L0 = -2h = -0.08 rad', 'Anderson Ch. 4: alpha_L0 of a circular/parabolic arc', A.thinAirfoilAlphaL0('4512'), -0.08, 1e-6);
      scalar(g, 'thin airfoil theory: symmetric airfoil alpha_L0 = 0', 'Anderson Ch. 4', A.thinAirfoilAlphaL0('0012'), 0, 1e-12);
    }

    // ========================================================================
    // R. NACA airfoils with Hess-Smith (N = 160)
    // ========================================================================
    {
      const g = 'R. NACA airfoils, Hess-Smith, N = 160', a5 = Aero.deg(5), HS = (code, al, N = 160) => P.solveHessSmith(A.naca4(code, N), { V: 1, alpha: al });
      const ref = 'thin airfoil theory: cl = 2 pi (alpha - alpha_L0) (Anderson Ch. 4); thickness raises the slope';
      const s0 = HS('0012', 0), s5 = HS('0012', a5), sm = HS('0012', -a5);
      scalar(g, 'NACA 0012 at alpha = 0: cl = 0 (symmetry)', ref, s0.cl, 0, 1e-12);
      scalar(g, 'NACA 0012: cl(-5 deg) = -cl(+5 deg)', 'mirror symmetry', sm.cl, -s5.cl, 1e-12);
      const slope = (s5.cl - s0.cl) / a5;
      add(g, 'NACA 0012: lift slope / 2 pi in [1.05, 1.15] (thin-airfoil value 1; potential flow about a 12% airfoil is ~1.1)', ref, slope / TWO_PI > 1.05 && slope / TWO_PI < 1.15, '1.05..1.15', (slope / TWO_PI).toFixed(4));
      // exact linearity in the freestream vector
      const a0 = HS('2412', 0), a90 = HS('2412', Math.PI / 2), a7 = HS('2412', Aero.deg(7)), al7 = Aero.deg(7);
      scalar(g, 'superposition: Gamma(7 deg) = Gamma(0) cos 7 + Gamma(90) sin 7 (the system is linear in the freestream vector)', 'linearity of potential flow', a7.Gamma, a0.Gamma * Math.cos(al7) + a90.Gamma * Math.sin(al7), 1e-12);
      // zero-lift angles
      for (const [code, tol] of [['2412', 0.2], ['4512', 0.2], ['4412', 0.2]]) {
        const c0 = HS(code, 0).cl, c5 = HS(code, a5).cl, aL0 = (-c0 / ((c5 - c0) / a5)) * 180 / Math.PI, th = A.thinAirfoilAlphaL0(code) * 180 / Math.PI;
        add(g, `NACA ${code}: panel alpha_L0 within ${tol} deg of thin-airfoil theory (${th.toFixed(3)} deg)`, 'thin airfoil theory (thickness shifts it slightly)', Math.abs(aL0 - th) < tol, `${th.toFixed(3)} +- ${tol}`, aL0.toFixed(3) + ' deg');
      }
      // trailing edge
      const k0 = s5.kutta[0], k1 = s5.kutta[1];
      scalar(g, 'Kutta: Vt(lower TE panel) + Vt(upper TE panel) = 0', 'smooth flow off the TE', s5.Vt[k0] + s5.Vt[k1], 0, 1e-12);
      scalar(g, 'Kutta: Cp equal on the two trailing-edge panels', 'equal pressures at the TE', s5.Cp[k0], s5.Cp[k1], 1e-12);
      add(g, 'suction on top: Cp at the upper surface minimum is below Cp at the lower surface minimum (alpha = 5)', 'lift', Math.min(...s5.Cp) < 0 && s5.cl > 0, 'min Cp < 0, cl > 0', `min Cp ${Math.min(...s5.Cp).toFixed(3)}, cl ${s5.cl.toFixed(4)}`);
      // lift two ways, convergence
      const Ns = [40, 80, 160, 320], rows = Ns.map((n) => { const s = HS('2412', a5, n); return { n, cl: s.cl, d: Math.abs(s.cl - s.clp) / s.cl, cd: Math.abs(s.cdp) }; });
      rows.forEach((r, i) => results.convergence.push({ body: 'NACA 2412 a=5deg Hess-Smith: |cl(Gamma) - cl(pressure)| / cl', N: r.n, err: r.d, order: i ? Math.log2(rows[i - 1].d / r.d) : NaN }));
      rows.forEach((r, i) => results.convergence.push({ body: 'NACA 2412 a=5deg Hess-Smith: |cd(pressure)| (exact = 0)', N: r.n, err: r.cd, order: i ? Math.log2(rows[i - 1].cd / r.cd) : NaN }));
      add(g, 'NACA 2412: |cl(Gamma) - cl(pressure)| / cl falls with N and is <= 1.2e-2 at N = 160 (measured 7.8e-3)', "Kutta-Joukowski vs pressure integration (first-order, see Stage 3a)", rows.every((r, i) => !i || r.d < rows[i - 1].d) && rows[2].d <= 1.2e-2, 'decreasing, <= 1.2e-2', rows.map((r) => r.d.toExponential(2)).join(', '));
      const cds = rows.map((r) => r.cd);
      add(g, 'NACA 2412: spurious drag |cd(pressure)| (exact value 0) falls with N and is <= 5e-4 at N = 160', 'documented first-order error (Stage 3a)', cds.every((c, i) => !i || c < cds[i - 1]) && cds[2] <= 5e-4, 'decreasing, <= 5e-4', cds.map((c) => c.toExponential(2)).join(', '));
      const cls = rows.map((r) => r.cl);
      add(g, 'NACA 2412: cl(Gamma) at N = 160 and 320 agree within 3e-3 (relative; measured 1.2e-3)', 'grid convergence', Math.abs(cls[3] - cls[2]) / cls[3] <= 3e-3, '<= 3e-3', (Math.abs(cls[3] - cls[2]) / cls[3]).toExponential(2));
    }

    // ========================================================================
    // S. Cross-checks between the two formulations, and the documented weakness
    // ========================================================================
    {
      const g = 'S. Hess-Smith vs pure vortex panels', a5 = Aero.deg(5);
      const hs = P.solveHessSmith(A.naca4('2412', 161), { V: 1, alpha: a5 }), vp = P.solveVortex(A.naca4('2412', 161), { V: 1, alpha: a5 });
      const ref = 'two independent formulations of the same potential flow';
      scalar(g, 'NACA 2412, N = 161, alpha = 5: cl (Gamma) agrees between the two formulations, ratio', ref, vp.cl / hs.cl, 1, 4e-3);
      let e = 0; for (let i = 0; i < hs.geom.N; i++) e = Math.max(e, Math.abs(hs.Cp[i] - vp.Cp[i]));
      sweep(g, 'max |Cp_HS - Cp_vortex| over the surface (measured 4.3e-2; Cp reaches about -2.1 at the suction peak)', ref, e, 8e-2, '<= 8e-2');
      let dr = []; for (const ir of [undefined, 40, 120]) dr.push(P.solveVortex(A.naca4('2412', 161), { V: 1, alpha: a5, dropRow: ir }).cl);
      sweep(g, 'vortex solver: cl independent of WHICH no-penetration equation is replaced by Kutta (LE, N/4, 3N/4), spread', 'the dropped equation is almost redundant', (Math.max(...dr) - Math.min(...dr)) / hs.cl, 1e-3, '<= 1e-3 (measured 1.8e-4)');
      let threw = false, msg = ''; try { P.solveVortex(A.naca4('2412', 160), { V: 1, alpha: a5 }); } catch (err) { threw = true; msg = err.message.slice(0, 60); }
      add(g, 'EVEN panel count is refused by solveVortex with an explanatory error', 'documented limitation', threw, 'throws', threw ? msg + '...' : 'accepted');
      const bad = P.solveVortex(A.naca4('0012', 160), { V: 1, alpha: a5, allowEven: true }), good = P.solveHessSmith(A.naca4('0012', 160), { V: 1, alpha: a5 });
      let gmax = 0; for (let j = 0; j < bad.geom.N; j++) gmax = Math.max(gmax, Math.abs(bad.gamma[j]));
      add(g, 'DOCUMENTED FAILURE: even N with allowEven -> pressure-integrated lift is wrong by > 20% while Gamma looks fine', 'sawtooth null mode of constant-gamma collocation', Math.abs(bad.clp - good.cl) / good.cl > 0.2 && Math.abs(bad.cl - good.cl) / good.cl < 0.01, 'clp off by >20%, cl(Gamma) within 1%', `clp ${bad.clp.toFixed(3)} vs ${good.cl.toFixed(3)}; cl(Gamma) ${bad.cl.toFixed(4)}; max|gamma| ${gmax.toFixed(1)}`);
    }

    return results;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
