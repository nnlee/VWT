/* ============================================================================
 * stage1-tests.js -- unit tests for js/physics/elementary.js
 * No DOM access: runs in a browser OR in Node (so it can be run headless).
 * Aero.runStage1Tests() returns an array of
 *     { group, name, ref, pass, expected, actual }
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero;
  const TWO_PI = 2 * Math.PI;

  Aero.runStage1Tests = function () {
    const F = Aero.Flow, E = Aero.Elementary;
    const results = [];
    const add = (group, name, ref, pass, expected, actual) =>
      results.push({ group, name, ref, pass: !!pass, expected: String(expected), actual: String(actual) });
    const fmt = (v) => (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5)) ? v.toExponential(4) : v.toFixed(6);

    // compare one number (absolute+relative tolerance)
    function scalar(g, n, ref, actual, expected, tol = 1e-12) {
      const err = Math.abs(actual - expected);
      add(g, n, ref, err <= tol * Math.max(1, Math.abs(expected)),
        fmt(expected), `${fmt(actual)}  (err ${err.toExponential(1)})`);
    }
    // report the worst error from a sweep
    function sweep(g, n, ref, maxErr, tol, expectedText) {
      add(g, n, ref, maxErr <= tol, expectedText || `max error <= ${tol}`, `max error = ${maxErr.toExponential(2)}`);
    }
    // trapezoid integral over a full circle of an analytic periodic function: spectrally accurate
    function circleIntegral(cx, cy, R, N, f) {
      let s = 0;
      for (let k = 0; k < N; k++) {
        const t = (TWO_PI * k) / N;
        s += f(cx + R * Math.cos(t), cy + R * Math.sin(t), t);
      }
      return (s * TWO_PI) / N;
    }

    // ========================================================================
    // A. Individual elements: textbook formulas at hand-computable points
    // ========================================================================
    {
      const g = 'A. Uniform flow';
      const ref = 'Anderson, "Uniform flow": psi = V y, u = V, v = 0';
      const p = Aero.uniform({ V: 10, alpha: 0 });
      scalar(g, 'psi(3,2) = V*y = 20', ref, E.uniform.psi(p, 3, 2), 20);
      const w = E.uniform.velocity(p, 3, 2);
      scalar(g, 'u = V = 10', ref, w.u, 10); scalar(g, 'v = 0', ref, w.v, 0);
      const q = Aero.uniform({ V: 10, alpha: Aero.deg(30) });
      const wq = E.uniform.velocity(q, 1, 1);
      scalar(g, 'alpha=30deg: u = V cos30', ref, wq.u, 10 * Math.cos(Aero.deg(30)));
      scalar(g, 'alpha=30deg: v = V sin30 = 5', ref, wq.v, 5);
      scalar(g, 'alpha=30deg: psi(2,3) = V(y cos a - x sin a)', ref,
        E.uniform.psi(q, 2, 3), 10 * (3 * Math.cos(Aero.deg(30)) - 2 * 0.5));
    }
    {
      const g = 'A. Source / sink';
      const ref = 'Anderson, "Source flow": Vr = Lambda/(2 pi r), psi = Lambda*theta/(2 pi)';
      const p = Aero.source({ strength: TWO_PI });          // Lambda = 2 pi -> Vr = 1/r
      let w = E.source.velocity(p, 2, 0);
      scalar(g, 'Lambda=2pi: u(2,0) = 1/2', ref, w.u, 0.5); scalar(g, 'v(2,0) = 0', ref, w.v, 0);
      w = E.source.velocity(p, 0, 4);
      scalar(g, 'u(0,4) = 0', ref, w.u, 0); scalar(g, 'v(0,4) = 1/4', ref, w.v, 0.25);
      scalar(g, 'psi at theta=90deg = Lambda/4 = pi/2', ref, E.source.psi(p, 0, 3), Math.PI / 2);
      const sink = Aero.source({ strength: -TWO_PI });
      scalar(g, 'sink: u(2,0) = -1/2 (flow inward)', ref, E.source.velocity(sink, 2, 0).u, -0.5);
      const off = Aero.source({ strength: TWO_PI, x0: 1, y0: -2 });
      w = E.source.velocity(off, 3, -2);
      scalar(g, 'offset source at (1,-2): u(3,-2) = 1/2', ref, w.u, 0.5);
      scalar(g, 'volume flux through circle r=3 = Lambda', 'Continuity: flux out = Lambda',
        circleIntegral(0, 0, 3, 720, (x, y, t) => { const v = E.source.velocity(p, x, y); return (v.u * Math.cos(t) + v.v * Math.sin(t)) * 3; }),
        TWO_PI, 1e-10);
      scalar(g, 'flux through circle NOT enclosing the source = 0', 'Continuity: no net flux',
        circleIntegral(5, 0, 1, 720, (x, y, t) => { const v = E.source.velocity(p, x, y); return (v.u * Math.cos(t) + v.v * Math.sin(t)) * 1; }),
        0, 1e-10);
    }
    {
      const g = 'A. Vortex';
      const ref = 'Anderson, "Vortex flow": Vtheta = -Gamma/(2 pi r), psi = (Gamma/2pi) ln r';
      const p = Aero.vortex({ gamma: TWO_PI });             // Gamma = 2 pi -> |Vtheta| = 1/r
      let w = E.vortex.velocity(p, 1, 0);
      scalar(g, 'Gamma>0 is CLOCKWISE: v(1,0) = -1 (points down)', ref, w.v, -1);
      scalar(g, 'u(1,0) = 0', ref, w.u, 0);
      w = E.vortex.velocity(p, 0, 2);
      scalar(g, 'clockwise: u(0,2) = +1/2 (points right on top)', ref, w.u, 0.5);
      scalar(g, 'psi(r=e) = Gamma/2pi * 1 = 1', ref, E.vortex.psi(p, Math.E, 0), 1);
      scalar(g, 'circulation: -closed integral V.ds (CCW, r=3) = Gamma', 'Anderson: Gamma = -oint V.ds',
        -circleIntegral(0, 0, 3, 720, (x, y, t) => { const v = E.vortex.velocity(p, x, y); return (-v.u * Math.sin(t) + v.v * Math.cos(t)) * 3; }),
        TWO_PI, 1e-10);
      scalar(g, 'circulation around a path NOT enclosing vortex = 0 (irrotational)', 'Kelvin / Stokes',
        circleIntegral(4, 0, 1, 720, (x, y, t) => { const v = E.vortex.velocity(p, x, y); return (-v.u * Math.sin(t) + v.v * Math.cos(t)) * 1; }),
        0, 1e-10);
    }
    {
      const g = 'A. Doublet';
      const ref = 'Anderson, "Doublet flow": psi = -(kappa/2pi) sin(theta)/r, Vr = -(kappa/2pi) cos(theta)/r^2';
      const p = Aero.doublet({ kappa: TWO_PI });            // kappa/2pi = 1
      scalar(g, 'psi(0,1) = -1', ref, E.doublet.psi(p, 0, 1), -1);
      scalar(g, 'psi(0,2) = -1/2', ref, E.doublet.psi(p, 0, 2), -0.5);
      let w = E.doublet.velocity(p, 1, 0);
      scalar(g, 'u(1,0) = Vr = -1', ref, w.u, -1); scalar(g, 'v(1,0) = 0', ref, w.v, 0);
      w = E.doublet.velocity(p, 0, 1);
      scalar(g, 'u(0,1) = Vtheta*(-sin) = +1', ref, w.u, 1);
      scalar(g, 'net flux through circle r=2 = 0', 'Doublet has zero net source strength',
        circleIntegral(0, 0, 2, 720, (x, y, t) => { const v = E.doublet.velocity(p, x, y); return (v.u * Math.cos(t) + v.v * Math.sin(t)) * 2; }),
        0, 1e-10);
    }
    {
      const g = 'A. Singularities';
      const ref = 'Numerical guard: no Infinity at the element centre';
      for (const [name, el] of [['source', Aero.source()], ['vortex', Aero.vortex()], ['doublet', Aero.doublet()]]) {
        const w = E[name].velocity(el, 0, 0);
        add(g, `${name}: velocity at its own centre is NaN (not Infinity)`, ref,
          Number.isNaN(w.u) && Number.isNaN(w.v), 'NaN, NaN', `${w.u}, ${w.v}`);
        add(g, `${name}: psi at its own centre is NaN`, ref, Number.isNaN(E[name].psi(el, 0, 0)), 'NaN', `${E[name].psi(el, 0, 0)}`);
      }
    }

    // ========================================================================
    // B. Internal consistency of EVERY element (and a messy combination):
    //    u = dpsi/dy, v = -dpsi/dx, div V = 0, curl V = 0
    //    This catches sign errors that formula-by-formula checks can miss.
    // ========================================================================
    {
      const g = 'B. Consistency (finite differences)';
      const flows = {
        uniform: [Aero.uniform({ V: 3, alpha: 0.4 })],
        source: [Aero.source({ strength: 5, x0: 0.3, y0: -0.2 })],
        vortex: [Aero.vortex({ gamma: 4, x0: -0.5, y0: 0.7 })],
        doublet: [Aero.doublet({ kappa: 6, x0: 0.2, y0: 0.1 })],
        'combination of all four': [
          Aero.uniform({ V: 2, alpha: 0.2 }), Aero.source({ strength: 3, x0: -1, y0: 0 }),
          Aero.vortex({ gamma: -2, x0: 1, y0: 1 }), Aero.doublet({ kappa: 1.5, x0: 0.5, y0: -1 })],
      };
      // avoid y=0 for x<0 (branch cut) and the element centres
      const pts = [[1.3, 0.7], [-0.8, 1.1], [2, -1.5], [-1.7, -0.6], [0.9, 2.2], [-2.4, 1.9], [0.1, -0.9]];
      // h2 small enough that truncation error (~h^2 * 3rd derivative, large near a doublet) stays << tol
      const h = 1e-6, h2 = 2e-5;
      for (const [name, fl] of Object.entries(flows)) {
        let eU = 0, eV = 0, eDiv = 0, eCurl = 0;
        for (const [x, y] of pts) {
          const w = F.velocity(fl, x, y);
          const dpsidy = (F.psi(fl, x, y + h) - F.psi(fl, x, y - h)) / (2 * h);
          const dpsidx = (F.psi(fl, x + h, y) - F.psi(fl, x - h, y)) / (2 * h);
          eU = Math.max(eU, Math.abs(w.u - dpsidy)); eV = Math.max(eV, Math.abs(w.v + dpsidx));
          const ux = (F.velocity(fl, x + h2, y).u - F.velocity(fl, x - h2, y).u) / (2 * h2);
          const uy = (F.velocity(fl, x, y + h2).u - F.velocity(fl, x, y - h2).u) / (2 * h2);
          const vx = (F.velocity(fl, x + h2, y).v - F.velocity(fl, x - h2, y).v) / (2 * h2);
          const vy = (F.velocity(fl, x, y + h2).v - F.velocity(fl, x, y - h2).v) / (2 * h2);
          eDiv = Math.max(eDiv, Math.abs(ux + vy)); eCurl = Math.max(eCurl, Math.abs(vx - uy));
        }
        sweep(g, `${name}: u = dpsi/dy`, 'Stream function definition', eU, 1e-6);
        sweep(g, `${name}: v = -dpsi/dx`, 'Stream function definition', eV, 1e-6);
        sweep(g, `${name}: div V = 0`, 'Incompressible continuity', eDiv, 1e-6);
        sweep(g, `${name}: curl V = 0`, 'Irrotational', eCurl, 1e-6);
      }
    }

    // ========================================================================
    // C. Superposition
    // ========================================================================
    {
      const g = 'C. Superposition';
      const a = Aero.uniform({ V: 2, alpha: 0.3 }), b = Aero.source({ strength: 3, x0: 1 }),
        c = Aero.vortex({ gamma: 2, y0: -1 }), d = Aero.doublet({ kappa: 4, x0: -1, y0: 1 });
      const all = [a, b, c, d];
      let e = 0;
      for (const [x, y] of [[0.5, 0.5], [-2, 1.5], [3, -2], [1.1, 0.3]]) {
        let sp = 0, su = 0, sv = 0;
        for (const el of all) { sp += E[el.type].psi(el, x, y); const w = E[el.type].velocity(el, x, y); su += w.u; sv += w.v; }
        const w = F.velocity(all, x, y);
        e = Math.max(e, Math.abs(F.psi(all, x, y) - sp), Math.abs(w.u - su), Math.abs(w.v - sv));
      }
      sweep(g, 'psi, u, v of a 4-element flow = sum of the individual elements', 'Laplace equation is linear', e, 1e-14);
      scalar(g, 'freestream speed of two uniform flows (3,0)+(0,4) = 5', 'vector sum',
        F.freestreamSpeed([Aero.uniform({ V: 3, alpha: 0 }), Aero.uniform({ V: 4, alpha: Math.PI / 2 })]), 5);
      scalar(g, 'Cp of a pure uniform flow = 0 everywhere (even at alpha=30deg)', 'Cp = 1 - (V/Vinf)^2',
        F.cp([Aero.uniform({ V: 7, alpha: 0.52 })], 1.2, -3.4), 0);
      let threw = false;
      try { F.cp([Aero.vortex()], 1, 1); } catch (err) { threw = true; }
      add(g, 'Cp with no uniform flow and no Vinf throws an error', 'Cp undefined without a reference', threw, 'throws', threw ? 'throws' : 'returned a value');
    }

    // ========================================================================
    // D. THE CYLINDER  (uniform flow + doublet)   V=25, R=1.5 (not unit values)
    // ========================================================================
    {
      const V = 25, R = 1.5, fl = Aero.Presets.cylinder({ V, R });
      const g = 'D. Cylinder: uniform + doublet';
      const ref = 'Anderson, "Nonlifting flow over a circular cylinder"';
      scalar(g, 'doublet strength kappa = 2 pi V R^2', ref, fl[1].kappa, TWO_PI * V * R * R);
      const Cp = (x, y) => F.cp(fl, x, y);

      // stagnation points
      for (const [nm, x] of [['(+R, 0) rear', R], ['(-R, 0) front', -R]]) {
        const w = F.velocity(fl, x, 0);
        scalar(g, `stagnation point ${nm}: |V| = 0`, ref + ' (stagnation points at theta = 0, 180)', Math.hypot(w.u, w.v), 0, 1e-12);
        scalar(g, `stagnation point ${nm}: Cp = 1`, 'Anderson Eq. 3.101 at theta = 0, pi', Cp(x, 0), 1, 1e-12);
      }
      // top / bottom
      for (const [nm, y] of [['top (theta=90)', R], ['bottom (theta=270)', -R]]) {
        const w = F.velocity(fl, 0, y);
        scalar(g, `${nm}: |V| = 2 V_inf`, 'Anderson: Vtheta = -2 V sin(theta)', Math.hypot(w.u, w.v), 2 * V, 1e-12);
        scalar(g, `${nm}: Cp = -3`, 'Anderson Eq. 3.101 at theta = pi/2', Cp(0, y), -3, 1e-12);
      }
      // Cp(theta) around the surface
      {
        let eCp = 0, eVt = 0, eVn = 0, ePsi = 0;
        for (let deg = 0; deg < 360; deg += 2.5) {
          const t = Aero.deg(deg), x = R * Math.cos(t), y = R * Math.sin(t);
          eCp = Math.max(eCp, Math.abs(Cp(x, y) - (1 - 4 * Math.sin(t) ** 2)));
          const w = F.velocity(fl, x, y);
          eVn = Math.max(eVn, Math.abs(w.u * Math.cos(t) + w.v * Math.sin(t)));          // normal component
          eVt = Math.max(eVt, Math.abs((-w.u * Math.sin(t) + w.v * Math.cos(t)) + 2 * V * Math.sin(t))); // Vtheta + 2V sin
          ePsi = Math.max(ePsi, Math.abs(F.psi(fl, x, y)));
        }
        sweep(g, 'Cp(theta) = 1 - 4 sin^2(theta) at 144 surface points', 'Anderson Eq. 3.101', eCp, 1e-12);
        sweep(g, 'Vtheta(R,theta) = -2 V sin(theta) at 144 surface points', 'Anderson Eq. 3.100', eVt, 1e-11);
        sweep(g, 'normal velocity on surface = 0 (no penetration)', 'Surface is a streamline', eVn, 1e-11);
        sweep(g, 'psi = 0 at 144 points on r = R', 'Anderson: psi = 0 is the cylinder', ePsi, 1e-11);
      }
      // psi = 0 contour found by root-finding along rays: must hit r = R exactly
      {
        let e = 0;
        for (let deg = 10; deg <= 170; deg += 10) {
          const t = Aero.deg(deg), c = Math.cos(t), s = Math.sin(t);
          let lo = 0.3 * R, hi = 3 * R;  // psi<0 inside the cylinder, >0 outside (for y>0)
          for (let i = 0; i < 80; i++) {
            const mid = 0.5 * (lo + hi);
            if (F.psi(fl, mid * c, mid * s) < 0) lo = mid; else hi = mid;
          }
          e = Math.max(e, Math.abs(0.5 * (lo + hi) - R));
        }
        sweep(g, 'psi=0 root along rays at 10..170 deg is at r = R', 'psi = 0 traces the cylinder', e, 1e-12);
        scalar(g, 'psi = 0 on the x-axis outside the body (dividing streamline)', 'psi = V y (1 - R^2/r^2) = 0 at y = 0', F.psi(fl, 5 * R, 0), 0, 1e-12);
      }
      // analytical psi everywhere
      {
        let e = 0;
        for (const [x, y] of [[2, 1], [-3, 0.5], [0.5, 4], [-1, -2], [6, -3]]) {
          const r2 = x * x + y * y;
          e = Math.max(e, Math.abs(F.psi(fl, x, y) - V * y * (1 - R * R / r2)));
        }
        sweep(g, 'psi(x,y) = V y (1 - R^2/r^2) at 5 off-surface points', 'Anderson: psi = V r sin(theta)(1 - R^2/r^2)', e, 1e-11);
      }
      // symmetry
      {
        let eP = 0, eC = 0, eU = 0, eV = 0, eA = 0;
        for (const [x, y] of [[2, 1], [3, 0.4], [1.7, 2.2], [4, 3], [R * 1.01, 0.1]]) {
          eP = Math.max(eP, Math.abs(F.psi(fl, -x, y) - F.psi(fl, x, y)));                // fore-aft: psi even in x
          eA = Math.max(eA, Math.abs(F.psi(fl, x, -y) + F.psi(fl, x, y)));                // up-down: psi odd in y
          eC = Math.max(eC, Math.abs(Cp(-x, y) - Cp(x, y)), Math.abs(Cp(x, -y) - Cp(x, y)));
          const a = F.velocity(fl, x, y), b = F.velocity(fl, -x, y);
          eU = Math.max(eU, Math.abs(a.u - b.u)); eV = Math.max(eV, Math.abs(a.v + b.v)); // u even, v odd in x
        }
        sweep(g, 'fore-aft symmetry: psi(-x,y) = psi(x,y)', 'streamline pattern mirrors about the y-axis', eP, 1e-12);
        sweep(g, 'fore-aft symmetry: u(-x,y) = u(x,y),  v(-x,y) = -v(x,y)', 'velocity mirrors', Math.max(eU, eV), 1e-12);
        sweep(g, 'up-down symmetry: psi(x,-y) = -psi(x,y)', 'streamline pattern mirrors about the x-axis', eA, 1e-12);
        sweep(g, 'Cp(-x,y) = Cp(x,y) = Cp(x,-y)', 'pressure field is symmetric', eC, 1e-12);
      }
      // far field
      {
        const x = 1000 * R, w = F.velocity(fl, x, 0.3 * x);
        scalar(g, 'far field (r=1000R): u -> V', 'doublet decays as 1/r^2', w.u, V, 1e-5);
        scalar(g, 'far field: Cp -> 0', 'freestream pressure', Cp(x, 0.3 * x), 0, 1e-5);
      }
      // d'Alembert paradox
      {
        const N = 720;
        // Integrate Cp * cos(theta) and Cp * sin(theta) around the surface (per unit radius):
        const Ix = circleIntegral(0, 0, R, N, (x, y, t) => Cp(x, y) * Math.cos(t));
        const Iy = circleIntegral(0, 0, R, N, (x, y, t) => Cp(x, y) * Math.sin(t));
        scalar(g, "d'Alembert: integral of Cp cos(theta) dtheta = 0  (drag = 0)", 'Anderson: "d\'Alembert\'s paradox"', Ix, 0, 1e-10);
        scalar(g, 'zero lift: integral of Cp sin(theta) dtheta = 0', 'Anderson: nonlifting cylinder, Cl = 0', Iy, 0, 1e-10);
      }
    }

    return results;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
