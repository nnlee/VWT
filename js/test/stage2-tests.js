/* ============================================================================
 * stage2-tests.js -- Rankine oval and rotating cylinder vs Anderson's closed forms
 * No DOM access. Aero.runStage2Tests() -> [{group,name,ref,pass,expected,actual}]
 * Where possible the "expected" side is written out by hand here (independent
 * of elementary.js), or comes from Aero.Analytic (closed forms, never used by
 * the solver itself).
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero;
  const TWO_PI = 2 * Math.PI;

  Aero.runStage2Tests = function () {
    const F = Aero.Flow;
    const results = [];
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
    function circleIntegral(cx, cy, R, N, f) {
      let s = 0;
      for (let k = 0; k < N; k++) { const t = (TWO_PI * k) / N; s += f(cx + R * Math.cos(t), cy + R * Math.sin(t), t); }
      return (s * TWO_PI) / N;
    }
    // Find r on the ray at angle phi (from the origin) where psi = 0, by bisection.
    // Valid for 0<phi<pi, where psi < 0 inside the body and > 0 outside.
    function bodyRadius(fl, phi, rMax) {
      const c = Math.cos(phi), s = Math.sin(phi);
      let lo = 1e-6, hi = rMax;
      for (let i = 0; i < 100; i++) {
        const m = 0.5 * (lo + hi);
        if (F.psi(fl, m * c, m * s) < 0) lo = m; else hi = m;
      }
      return 0.5 * (lo + hi);
    }

    // ========================================================================
    // E. RANKINE OVAL     V = 20, Lambda = 30, a = 2
    // ========================================================================
    {
      const V = 20, Lam = 30, a = 2;
      const fl = Aero.Presets.rankineOval({ V, Lambda: Lam, a });
      const A = Aero.Analytic.rankine({ V, Lambda: Lam, a });
      const g = 'E. Rankine oval (uniform + source + sink)';
      const ref = 'Anderson, "Nonlifting flow over a Rankine oval"';

      scalar(g, 'analytic half-length xs = a sqrt(1 + Lambda/(pi V a))', ref, A.xs, a * Math.sqrt(1 + Lam / (Math.PI * V * a)), 1e-14);
      // stagnation points
      for (const s of [-1, 1]) {
        const w = F.velocity(fl, s * A.xs, 0);
        scalar(g, `stagnation point x = ${s > 0 ? '+' : '-'}xs: |V| = 0`, ref, Math.hypot(w.u, w.v), 0, 1e-11);
        scalar(g, `stagnation point x = ${s > 0 ? '+' : '-'}xs: Cp = 1`, 'Cp = 1 - (V/Vinf)^2', F.cp(fl, s * A.xs, 0), 1, 1e-11);
      }
      // body crosses the y axis at +-h  (psi = 0 there)
      scalar(g, 'psi(0, +h) = 0, h from transcendental equation', 'psi = 0 is the body: h = (Lambda/(pi V)) atan(a/h)', F.psi(fl, 0, A.h), 0, 1e-11);
      scalar(g, 'psi(0, -h) = 0', 'symmetry', F.psi(fl, 0, -A.h), 0, 1e-11);
      scalar(g, 'psi = 0 on the x-axis outside the body (x = 1.5 xs)', 'dividing streamline', F.psi(fl, 1.5 * A.xs, 0), 0, 1e-12);
      scalar(g, 'psi = 0 on the x-axis outside the body (x = -1.5 xs)', 'dividing streamline', F.psi(fl, -1.5 * A.xs, 0), 0, 1e-12);
      // psi=0 found numerically along rays agrees with the closed forms
      scalar(g, 'numerical psi=0 root on the +y ray = analytic h', 'root-finding on psi vs transcendental eq.', bodyRadius(fl, Math.PI / 2, 10 * A.xs), A.h, 1e-10);
      scalar(g, 'numerical psi=0 root on a ray 0.001 rad above the x-axis -> xs', 'nose of the oval', bodyRadius(fl, 1e-3, 10 * A.xs), A.xs, 1e-4);
      scalar(g, 'numerical psi=0 root on a ray 0.001 rad below the -x axis -> xs', 'tail of the oval', bodyRadius(fl, Math.PI - 1e-3, 10 * A.xs), A.xs, 1e-4);
      // velocity at the top: u = V + Lambda a /(pi (a^2+h^2)), v = 0
      {
        const w = F.velocity(fl, 0, A.h);
        scalar(g, 'u at top (0,h) = V + Lambda a / (pi (a^2+h^2))', 'velocity on the y-axis', w.u, A.uTop, 1e-12);
        scalar(g, 'v at top (0,h) = 0', 'symmetry', w.v, 0, 1e-12);
        scalar(g, 'Cp at top = 1 - (u/V)^2', 'Bernoulli', F.cp(fl, 0, A.h), A.CpTop, 1e-12);
        add(g, 'Cp at top is negative (suction)', 'u > V at the shoulder', A.CpTop < 0, '< 0', fmt(A.CpTop));
      }
      // independent hand-written formulas (do not call elementary.js)
      {
        let eP = 0, eU = 0, eV = 0;
        for (const [x, y] of [[0.7, 1.1], [-3.2, 0.9], [5, 2], [-1, 4], [2.5, 0.2]]) {
          const dx1 = x + a, dx2 = x - a, r1 = dx1 * dx1 + y * y, r2 = dx2 * dx2 + y * y;
          const psiH = V * y + (Lam / TWO_PI) * (Math.atan2(y, dx1) - Math.atan2(y, dx2));
          const uH = V + (Lam / TWO_PI) * (dx1 / r1 - dx2 / r2);
          const vH = (Lam / TWO_PI) * y * (1 / r1 - 1 / r2);
          const w = F.velocity(fl, x, y);
          eP = Math.max(eP, Math.abs(F.psi(fl, x, y) - psiH)); eU = Math.max(eU, Math.abs(w.u - uH)); eV = Math.max(eV, Math.abs(w.v - vH));
        }
        sweep(g, 'psi matches hand-written psi = V y + (Lambda/2pi)(theta1 - theta2)', ref, eP, 1e-13);
        sweep(g, 'u, v match hand-written Cartesian formulas', ref, Math.max(eU, eV), 1e-13);
      }
      // surface is a streamline: velocity parallel to the numerically found tangent
      {
        let e = 0;
        for (let deg = 5; deg < 180; deg += 5) {
          const p = Aero.deg(deg), d = 1e-4;
          const r0 = bodyRadius(fl, p, 10 * A.xs), rP = bodyRadius(fl, p + d, 10 * A.xs), rM = bodyRadius(fl, p - d, 10 * A.xs);
          const tx = rP * Math.cos(p + d) - rM * Math.cos(p - d), ty = rP * Math.sin(p + d) - rM * Math.sin(p - d);
          const w = F.velocity(fl, r0 * Math.cos(p), r0 * Math.sin(p));
          e = Math.max(e, Math.abs(tx * w.v - ty * w.u) / (Math.hypot(tx, ty) * Math.hypot(w.u, w.v)));  // sin(angle) between V and tangent
        }
        sweep(g, 'velocity is tangent to the psi=0 surface at 35 points (sin of angle)', 'body is a streamline', e, 1e-6);
      }
      // symmetry
      {
        let eP = 0, eA = 0, eC = 0;
        for (const [x, y] of [[0.7, 1.1], [3.2, 0.9], [5, 2], [1, 4], [2.5, 0.5]]) {
          eP = Math.max(eP, Math.abs(F.psi(fl, -x, y) - F.psi(fl, x, y)));
          eA = Math.max(eA, Math.abs(F.psi(fl, x, -y) + F.psi(fl, x, y)));
          eC = Math.max(eC, Math.abs(F.cp(fl, -x, y) - F.cp(fl, x, y)), Math.abs(F.cp(fl, x, -y) - F.cp(fl, x, y)));
        }
        sweep(g, 'fore-aft symmetry psi(-x,y) = psi(x,y)', 'oval is symmetric', eP, 1e-13);
        sweep(g, 'up-down symmetry psi(x,-y) = -psi(x,y)', 'oval is symmetric', eA, 1e-13);
        sweep(g, 'Cp(-x,y) = Cp(x,y) = Cp(x,-y)', 'no drag, no lift', eC, 1e-12);
      }
      // flux through a small circle around the source / sink only
      scalar(g, 'flux out of a circle enclosing only the source = Lambda', 'source strength', circleIntegral(-a, 0, 1, 720, (x, y, t) => { const w = F.velocity(fl, x, y); return (w.u * Math.cos(t) + w.v * Math.sin(t)); }), Lam, 1e-9);
      scalar(g, 'flux out of a circle enclosing only the sink = -Lambda', 'sink strength', circleIntegral(a, 0, 1, 720, (x, y, t) => { const w = F.velocity(fl, x, y); return (w.u * Math.cos(t) + w.v * Math.sin(t)); }), -Lam, 1e-9);
      scalar(g, 'flux out of a large circle enclosing both = 0 (closed body)', 'net source strength 0', circleIntegral(0, 0, 30, 720, (x, y, t) => { const w = F.velocity(fl, x, y); return (w.u * Math.cos(t) + w.v * Math.sin(t)) * 30; }), 0, 1e-8);
      // far field
      { const w = F.velocity(fl, 1e4, 3e3); scalar(g, 'far field: u -> V', 'source/sink dipole decays', w.u, V, 1e-6); }
      // geometry sanity across parameter range
      {
        let ok = true, txt = [];
        for (const k of [0.1, 0.5, 1, 3]) {                 // k = Lambda/(pi V a)
          const aa = 1, VV = 1, LL = k * Math.PI;
          const An = Aero.Analytic.rankine({ V: VV, Lambda: LL, a: aa });
          const f = Aero.Presets.rankineOval({ V: VV, Lambda: LL, a: aa });
          const err = Math.abs(F.psi(f, 0, An.h)) + Math.abs(F.velocity(f, An.xs, 0).u);
          ok = ok && err < 1e-10; txt.push(`k=${k}: xs/a=${An.xs.toFixed(4)}, h/a=${An.h.toFixed(4)}`);
        }
        add(g, 'h and xs consistent with psi and u=0 for Lambda/(pi V a) = 0.1, 0.5, 1, 3', ref, ok, 'err < 1e-10 each', txt.join('; '));
      }
    }

    // ========================================================================
    // F. ROTATING CYLINDER      V = 30, R = 0.8, g = Gamma/(4 pi V R) = 0, .5, 1, 1.5
    // ========================================================================
    {
      const V = 30, R = 0.8, rho = 1.225, q = 0.5 * rho * V * V;
      for (const gg of [0, 0.5, 1, 1.5]) {
        const Gam = 4 * Math.PI * V * R * gg;
        const fl = Aero.Presets.rotatingCylinder({ V, R, Gamma: Gam });
        const A = Aero.Analytic.rotatingCylinder({ V, R, Gamma: Gam });
        const g = `F. Rotating cylinder, Gamma/(4 pi V R) = ${gg}`;
        const ref = 'Anderson, "Lifting flow over a cylinder"';
        const Cp = (x, y) => F.cp(fl, x, y);

        // stagnation points
        A.stagnation.forEach((s, i) => {
          const w = F.velocity(fl, s.x, s.y);
          scalar(g, `stagnation point ${i + 1} at (${s.x.toFixed(4)}, ${s.y.toFixed(4)}): |V| = 0`, ref + ': sin(theta_s) = -Gamma/(4 pi V R)', Math.hypot(w.u, w.v), 0, 1e-10 * V);
          if (gg <= 1) scalar(g, `stagnation point ${i + 1} on the surface: Cp = 1`, 'Cp = 1 - Vtheta^2/V^2 with Vtheta = 0', Cp(s.x, s.y), 1, 1e-10);
        });
        add(g, 'number of stagnation points predicted', gg < 1 ? 'two on the surface' : gg === 1 ? 'one, at the bottom of the cylinder' : 'one, off the surface on the -y axis', A.stagnation.length === (gg < 1 ? 2 : 1), gg < 1 ? 2 : 1, A.stagnation.length);

        // surface sweep
        let eVt = 0, eVn = 0, eCp = 0, ePsi = 0, minV = Infinity;
        const psiBody = (Gam / TWO_PI) * Math.log(R);
        for (let deg = 0; deg < 360; deg += 2.5) {
          const t = Aero.deg(deg), x = R * Math.cos(t), y = R * Math.sin(t), w = F.velocity(fl, x, y);
          const vt = -w.u * Math.sin(t) + w.v * Math.cos(t), vn = w.u * Math.cos(t) + w.v * Math.sin(t);
          eVt = Math.max(eVt, Math.abs(vt - A.vTheta(t))); eVn = Math.max(eVn, Math.abs(vn));
          eCp = Math.max(eCp, Math.abs(Cp(x, y) - A.cp(t))); ePsi = Math.max(ePsi, Math.abs(F.psi(fl, x, y) - psiBody));
          minV = Math.min(minV, Math.hypot(w.u, w.v));
        }
        sweep(g, 'Vtheta = -2V sin(theta) - Gamma/(2 pi R), 144 pts', ref, eVt, 1e-10);
        sweep(g, 'normal velocity on r = R is 0', 'surface is a streamline', eVn, 1e-11);
        sweep(g, 'Cp = 1 - (2 sin(theta) + Gamma/(2 pi R V))^2, 144 pts', ref, eCp, 1e-11);
        sweep(g, 'psi on r = R is constant = (Gamma/2pi) ln R  (Anderson: 0 with ln(r/R))', 'vortex psi differs by a constant', ePsi, 1e-11);
        if (gg > 1) add(g, 'no stagnation point on the surface (min |V| on r=R > 0)', ref, minV > 0.5 * V * (2 * gg - 2) - 1e-9, `>= ${(V * (2 * gg - 2)).toFixed(3)}`, minV.toFixed(6));

        // circulation, lift
        for (const rr of [1.5 * R, 4 * R]) {
          scalar(g, `circulation: -closed integral V.ds on r = ${(rr / R).toFixed(1)}R equals Gamma`, 'Anderson: Gamma = -oint V.ds (path independent)',
            -circleIntegral(0, 0, rr, 720, (x, y, t) => { const w = F.velocity(fl, x, y); return (-w.u * Math.sin(t) + w.v * Math.cos(t)) * rr; }), Gam, 1e-9);
        }
        const Isin = circleIntegral(0, 0, R, 1440, (x, y, t) => Cp(x, y) * Math.sin(t));
        const Icos = circleIntegral(0, 0, R, 1440, (x, y, t) => Cp(x, y) * Math.cos(t));
        scalar(g, 'cl = -(1/2) oint Cp sin(theta) dtheta = Gamma/(V R)', 'lift coefficient, reference length 2R', -0.5 * Isin, A.cl, 1e-10);
        scalar(g, 'cd = -(1/2) oint Cp cos(theta) dtheta = 0', "d'Alembert paradox", -0.5 * Icos, 0, 1e-10);
        scalar(g, "lift from pressure integration, L' = -q R oint Cp sin(theta) dtheta, equals rho V Gamma (Kutta-Joukowski)", 'Anderson, Kutta-Joukowski theorem',
          -q * R * Isin, Aero.Lift.kuttaJoukowski(rho, V, Gam), 1e-9);
      }

      // specific hand-computed numbers for g = 0.5 (Gamma/(2 pi R V) = 1)
      {
        const g = 'F. Rotating cylinder: hand-computed spot values (g = 0.5)';
        const Gam = 4 * Math.PI * V * R * 0.5, fl = Aero.Presets.rotatingCylinder({ V, R, Gamma: Gam });
        const ref = 'Cp = 1 - (2 sin(theta) + 1)^2';
        scalar(g, 'Cp at top (theta = 90): 1 - 9 = -8', ref, F.cp(fl, 0, R), -8, 1e-11);
        scalar(g, 'Cp at bottom (theta = 270): 1 - 1 = 0', ref, F.cp(fl, 0, -R), 0, 1e-11);
        const w = F.velocity(fl, 0, R);
        scalar(g, 'speed at top = 2V + Gamma/(2 pi R) = 3V (clockwise adds on top)', 'Vtheta = -2V sin(theta) - Gamma/(2 pi R); top: u = +3V', w.u, 3 * V, 1e-10);
        scalar(g, 'stagnation angles: sin(theta_s) = -0.5 -> theta = -30 deg and 210 deg', 'lower half of the cylinder', Math.asin(-0.5) * 180 / Math.PI, -30, 1e-12);
        const neg = Aero.Presets.rotatingCylinder({ V, R, Gamma: -Gam });
        add(g, 'counter-clockwise (Gamma<0): lift reverses sign', 'L\' = rho V Gamma', -0.5 * circleIntegral(0, 0, R, 1440, (x, y, t) => F.cp(neg, x, y) * Math.sin(t)) < 0, 'cl < 0', 'cl < 0');
        // Gamma = 0 reduces to the Stage 1 cylinder
        const cyl0 = Aero.Presets.cylinder({ V, R }), rc0 = Aero.Presets.rotatingCylinder({ V, R, Gamma: 0 });
        let e = 0; for (const [x, y] of [[2, 1], [-1.5, 0.5], [0.3, -2]]) e = Math.max(e, Math.abs(F.cp(cyl0, x, y) - F.cp(rc0, x, y)));
        sweep(g, 'Gamma = 0 reduces exactly to the Stage 1 cylinder', 'consistency with Stage 1', e, 1e-14);
      }
    }
    return results;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
