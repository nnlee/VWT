/* ============================================================================
 * stage3c-tests.js -- Stage 3c: airfoil presets, NACA 5-digit, Joukowski, analyze(), liftCurve()
 * ----------------------------------------------------------------------------
 * Groups T-Z. Needs elementary, linalg, panels, airfoils. Tolerances come from MEASURED
 * values (quoted in the test text); where the method is known to be weak the test says
 * "DOCUMENTED" and pins the weakness so that an accidental change is noticed.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero;
  const TWO_PI = 2 * Math.PI;

  Aero.runStage3cTests = function () {
    const P = Aero.Panels, A = Aero.Airfoils, deg = Aero.deg, results = [];
    results.convergence = [];
    const add = (group, name, ref, pass, expected, actual) =>
      results.push({ group, name, ref, pass: !!pass, expected: String(expected), actual: String(actual) });
    const fmt = (v) => (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e5)) ? v.toExponential(4) : v.toFixed(6);
    function scalar(g, n, ref, actual, expected, tol) {
      const err = Math.abs(actual - expected);
      add(g, n, ref, err <= tol, `${fmt(expected)} +- ${tol}`, `${fmt(actual)}  (err ${err.toExponential(1)})`);
    }
    function bound(g, n, ref, value, tol, expectedText) {
      add(g, n, ref, value <= tol, expectedText || `<= ${tol}`, value.toExponential(2));
    }
    const orders = (errs) => errs.slice(1).map((e, i) => Math.log2(errs[i] / e));
    const throws = (f) => { try { f(); } catch (e) { return true; } return false; };

    const ids = A.list().map((p) => p.id);

    // ========================================================================
    // T. NACA 5-digit mean line and thin-airfoil facts
    // ========================================================================
    {
      const g = 'T. NACA 23012 (5-digit) and thin-airfoil theory';
      const p = A.parse5('23012');
      add(g, 'parse5("23012"): design cl 0.3, thickness 12%, line 230 with m = 0.2025, k1 = 15.957', 'Abbott & von Doenhoff, 230 mean line', Math.abs(p.designCl - 0.3) < 1e-12 && p.t === 0.12 && p.m === 0.2025 && p.k1 === 15.957, '0.3, 0.12, 0.2025, 15.957', `${p.designCl}, ${p.t}, ${p.m}, ${p.k1}`);
      const e = 1e-9, l = A.camber('23012', p.m - e), r = A.camber('23012', p.m + e);
      bound(g, 'camber line is continuous with continuous slope at x = m (the two polynomial pieces join)', 'mean line construction', Math.max(Math.abs(l.yc - r.yc), Math.abs(l.dyc - r.dyc)), 1e-7);
      scalar(g, 'camber line is zero at the leading and trailing edge: yc(0) and yc(1)', 'mean line', Math.abs(A.camber('23012', 0).yc) + Math.abs(A.camber('23012', 1).yc), 0, 1e-12);
      scalar(g, 'thin airfoil theory: design (ideal) cl of the 230 line = 0.3', 'cl_i = 2 integral (dz/dx) cos(theta) dtheta; the line was DESIGNED for 0.3', A.thinAirfoilDesignCl('23012'), 0.3, 1e-3);
      scalar(g, 'thin airfoil theory: zero-lift angle of 23012 in degrees; tabulated values for this section are quoted between -1.1 and -1.2 (from memory, not checked against the book)', 'Abbott & von Doenhoff (experimental values include viscous effects, so not identical)', A.thinAirfoilAlphaL0('23012') * 180 / Math.PI, -1.15, 0.1);
      let tmax = 0; for (let k = 1; k < 2000; k++) tmax = Math.max(tmax, 2 * A.thickness('23012', k / 2000));
      scalar(g, 'maximum thickness of the 12% section = 0.12', 'NACA thickness formula', tmax, 0.12, 5e-4);
      scalar(g, 'closed trailing edge: thickness(1) = 0', 'a4 = 0.1036', A.thickness('23012', 1), 0, 1e-12);
      add(g, 'invalid codes are rejected: "23112" (reflex line), "99999", "123"', 'input validation', throws(() => A.naca5('23112', 40)) && throws(() => A.parse5('99999')) && throws(() => A.naca4('123', 40)), 'all throw', 'checked');
      const g5 = A.naca5('23012', 100);
      add(g, 'naca5 panelling: 100 panels, clockwise (reversed = false), kutta = [0, 99], TE at (1, 0)', 'same conventions as naca4', g5.N === 100 && !g5.reversed && g5.kutta[0] === 0 && g5.kutta[1] === 99 && Math.abs(g5.x[0] - 1) < 1e-12 && Math.abs(g5.y[0]) < 1e-12, 'true', `${g5.N} ${g5.reversed} ${g5.kutta}`);
    }

    // ========================================================================
    // U. Preset API
    // ========================================================================
    {
      const g = 'U. Preset library';
      add(g, 'list() offers the six presets', 'agreed scope: 0012, 2412, 4412, 23012, flat plate, Joukowski', ids.join() === 'naca0012,naca2412,naca4412,naca23012,flatplate,joukowski-sym', 'naca0012,naca2412,naca4412,naca23012,flatplate,joukowski-sym', ids.join());
      add(g, 'unknown preset id throws a helpful error', 'input validation', throws(() => A.preset('naca9999', 50)) && throws(() => A.analyze({ airfoil: 'nope' })), 'throws', 'checked');
      for (const id of ids) {
        const geo = A.preset(id, 120);
        let xmin = Infinity, xmax = -Infinity; for (let i = 0; i < geo.N; i++) { xmin = Math.min(xmin, geo.x[i]); xmax = Math.max(xmax, geo.x[i]); }
        add(g, `${id}: 120 panels, clockwise, TE at (1,0), leading edge within 1e-3 of x = 0, kutta = [0, N-1], positive area`, 'conventions of panels.js / airfoils.js',
          geo.N === 120 && geo.reversed === false && Math.abs(geo.x[0] - 1) < 1e-9 && Math.abs(geo.y[0]) < 1e-9 && Math.abs(xmin) < 1e-3 && Math.abs(xmax - 1) < 1e-9 && geo.kutta[1] === 119 && geo.area > 0,
          'true', `N ${geo.N}, rev ${geo.reversed}, TE (${geo.x[0].toFixed(4)}, ${geo.y[0].toFixed(5)}), xmin ${xmin.toFixed(5)}, xmax ${xmax.toFixed(6)}, area ${geo.area.toFixed(4)}`);
      }
      const clsym = {};
      for (const id of ids) {
        const r = A.analyze({ airfoil: id, alpha: deg(5) }), n = r.N;
        bound(g, `${id}: analyze() Kutta residual |Vt_first + Vt_last|/V at alpha = 5`, 'smooth trailing edge flow', Math.abs(r.Vt[0] + r.Vt[n - 1]) / r.V, 1e-9);
        add(g, `${id}: analyze() picks method + panel count`, 'auto rule', (id === 'joukowski-sym' ? r.method === 'vortex' && r.N === 161 : r.method === 'hess-smith' && r.N === 160), id === 'joukowski-sym' ? 'vortex, N = 161' : 'hess-smith, N = 160', `${r.method}, N = ${r.N}`);
      }
      for (const id of ['naca0012', 'flatplate', 'joukowski-sym']) {
        const a0 = A.analyze({ airfoil: id, alpha: 0 }), ap = A.analyze({ airfoil: id, alpha: deg(3) }), am = A.analyze({ airfoil: id, alpha: deg(-3) });
        bound(g, `${id} (symmetric): cl(0) = 0`, 'symmetry', Math.abs(a0.cl), id === 'joukowski-sym' ? 2e-4 : 1e-10, id === 'joukowski-sym' ? '<= 2e-4 (pure vortex with a dropped row is not exactly symmetric)' : '<= 1e-10');
        bound(g, `${id} (symmetric): cl(3 deg) + cl(-3 deg) = 0`, 'symmetry', Math.abs(ap.cl + am.cl), id === 'joukowski-sym' ? 2e-4 : 1e-10, id === 'joukowski-sym' ? '<= 2e-4' : '<= 1e-10');
      }
    }

    // ========================================================================
    // V. Flat plate
    // ========================================================================
    {
      const g = 'V. Thin flat plate (2% thick) vs thin airfoil theory';
      const lc = A.liftCurve('flatplate', { alphasDeg: [-4, -2, 0, 2, 4, 6, 8, 10] });
      scalar(g, 'lift slope / 2 pi = 1 + 0.77 t/c for t/c = 0.02 (thin-airfoil value 1, thickness correction)', 'Anderson Ch. 4: dcl/dalpha = 2 pi (thin theory); thickness factor 1 + 0.77 t/c is the standard approximation (Abbott & von Doenhoff)', lc.slopeOver2pi, 1.0154, 4e-3);
      scalar(g, 'zero-lift angle of the symmetric plate = 0 (degrees)', 'thin theory', lc.alphaL0 * 180 / Math.PI, 0, 0.01);
      const r = A.analyze({ airfoil: 'flatplate', alpha: deg(5) });
      scalar(g, 'cl at 5 deg from Gamma and from pressure agree for the plate', 'Kutta-Joukowski vs integration', r.clPressure / r.clGamma, 1, 1e-3);
      add(g, 'DOCUMENTED: leading-edge suction peak of the plate is huge (Cp min below -20 at 5 deg) because the nose radius is tiny', 'thin plate physics: flow turns a sharp edge', r.minCp.value < -20, '< -20', r.minCp.value.toFixed(1));
    }

    // ========================================================================
    // W. Joukowski airfoils: exact solution
    // ========================================================================
    {
      const g = 'W. Joukowski airfoils (cusped TE), exact solution';
      const al = deg(5), ref = 'conformal map w = z + b^2/z of the lifting cylinder, Kutta at z = b';
      for (const [nm, opt] of [['symmetric', { ex: 0.09 }], ['cambered', { ex: 0.09, ey: 0.06 }]]) {
        const geo = A.joukowski(2000, opt), ex = geo.exact(al);
        let fx = 0, fy = 0;
        for (let i = 0; i < geo.N; i++) { const c = ex.CpAt(i); fx -= c * geo.s[i] * geo.nx[i]; fy -= c * geo.s[i] * geo.ny[i]; }
        const clInt = -fx * Math.sin(al) + fy * Math.cos(al), cdInt = fx * Math.cos(al) + fy * Math.sin(al);
        scalar(g, `${nm}: INDEPENDENT check of the exact reference: pressure integral of the exact Cp gives the exact cl (Kutta-Joukowski)`, 'd Alembert / Kutta-Joukowski', clInt, ex.cl, 1e-4);
        bound(g, `${nm}: and exact cd from the same integral is 0 (d Alembert)`, 'd Alembert paradox', Math.abs(cdInt), 1e-5);
      }
      scalar(g, 'symmetric Joukowski thickness (max y - min y) used in the label: about 0.107 chords', 'geometry', (() => { const q = A.joukowski(400, { ex: 0.09 }); let a = -9, b = 9; for (let i = 0; i < q.N; i++) { a = Math.max(a, q.y[i]); b = Math.min(b, q.y[i]); } return a - b; })(), 0.1071, 2e-3);
      // pure vortex panels (odd N), row dropped on the middle of the upper surface, as analyze() does
      const rowsS = [];
      for (const N of [81, 161, 321, 641]) {
        const geo = A.joukowski(N, { ex: 0.09 }), ex = geo.exact(al), s = P.solveVortex(geo, { V: 1, alpha: al, dropRow: Math.floor(3 * N / 4) });
        let e = 0; for (let i = 0; i < N; i++) e = Math.max(e, Math.abs(s.Cp[i] - ex.CpAt(i)));
        rowsS.push({ n: N, pe: Math.abs(s.clp - ex.cl) / ex.cl, cpe: e, kut: Math.abs(s.Vt[0] + s.Vt[N - 1]) });
      }
      rowsS.forEach((r, i) => {
        results.convergence.push({ body: 'Joukowski (symmetric), vortex panels: |cl(pressure) rel. error|', N: r.n, err: r.pe, order: i ? Math.log2(rowsS[i - 1].pe / r.pe) : NaN });
        results.convergence.push({ body: 'Joukowski (symmetric), vortex panels: max Cp error', N: r.n, err: r.cpe, order: i ? Math.log2(rowsS[i - 1].cpe / r.cpe) : NaN });
      });
      const oc = orders(rowsS.map((r) => r.cpe));
      bound(g, 'symmetric, vortex panels N = 161: cl (pressure) relative error', ref, rowsS[1].pe, 3e-4, '<= 3e-4 (measured 8e-5)');
      bound(g, 'symmetric, vortex panels N = 641: cl (pressure) relative error', ref, rowsS[3].pe, 1e-4, '<= 1e-4 (measured 2.7e-5)');
      bound(g, 'symmetric, vortex panels N = 161: max Cp error over ALL panels', ref, rowsS[1].cpe, 4e-2, '<= 4e-2 (measured 0.031)');
      add(g, 'symmetric: max Cp error falls at order >= 0.8 over the last two doublings (first order)', 'convergence', oc.slice(1).every((o) => o >= 0.8), '>= 0.8', oc.map((o) => o.toFixed(2)).join(', ') + '  errors ' + rowsS.map((r) => r.cpe.toExponential(2)).join(', '));
      bound(g, 'Kutta residual |Vt_first + Vt_last| (V = 1) at every N', 'Kutta', Math.max(...rowsS.map((r) => r.kut)), 1e-10);
      // cambered: lift only
      const rowsC = [];
      for (const N of [161, 321, 641]) {
        const geo = A.joukowski(N, { ex: 0.09, ey: 0.06 }), ex = geo.exact(al), s = P.solveVortex(geo, { V: 1, alpha: al, dropRow: Math.floor(3 * N / 4) });
        rowsC.push({ n: N, pe: Math.abs(s.clp - ex.cl) / ex.cl });
        results.convergence.push({ body: 'Joukowski (cambered), vortex panels: |cl(pressure) rel. error|', N, err: Math.abs(s.clp - ex.cl) / ex.cl, order: rowsC.length > 1 ? Math.log2(rowsC[rowsC.length - 2].pe / rowsC[rowsC.length - 1].pe) : NaN });
      }
      bound(g, 'cambered, vortex panels, N = 161, 321, 641: cl (pressure) relative error', ref, Math.max(...rowsC.map((r) => r.pe)), 5e-4, '<= 5e-4 (measured 1.4e-4, 9e-5, 6e-5)');
      // why analyze() does not use Hess-Smith here
      const geo = A.joukowski(160, { ex: 0.09 }), ex = geo.exact(al), hs = P.solveHessSmith(geo, { V: 1, alpha: al }), vo = A.joukowski(161, { ex: 0.09 }), vs = P.solveVortex(vo, { V: 1, alpha: al, dropRow: 120 });
      const eh = Math.abs(hs.cl - ex.cl) / ex.cl, evv = Math.abs(vs.clp - vo.exact(al).cl) / ex.cl;
      add(g, 'DOCUMENTED: at the cusped trailing edge Hess-Smith (N = 160) is 1-5% off in cl, at least 30 times worse than vortex panels (N = 161); hence the automatic method choice', 'measured: HS 2.9e-2 vs vortex 8e-5', eh > 1e-2 && eh < 5e-2 && eh > 30 * evv, 'HS in 1e-2..5e-2 and > 30 x vortex', `HS ${eh.toExponential(2)}, vortex ${evv.toExponential(2)}`);
      const ka = A.joukowski(160, { ex: 0.09 });
      const spread = [[0, 159], [1, 158], [2, 157]].map((k) => Math.abs(P.solveHessSmith(ka, { V: 1, alpha: al, kutta: k }).cl - ex.cl) / ex.cl);
      add(g, 'DOCUMENTED: Hess-Smith lift at the cusp depends on WHICH two panels carry the Kutta condition (error changes by >2x between [0,N-1], [1,N-2], [2,N-3]) -- a sign of ill-conditioning there', 'measured 2.9e-2, 1.1e-2, 5.5e-3', Math.max(...spread) / Math.min(...spread) > 2, 'ratio > 2', spread.map((v) => v.toExponential(2)).join(', '));
    }

    // ========================================================================
    // X. analyze()
    // ========================================================================
    {
      const g = 'X. analyze(): the one-call API';
      const r = A.analyze({ airfoil: 'naca0012', alpha: deg(5) });
      const keys = ['id', 'method', 'N', 'V', 'alpha', 'chord', 'cl', 'clGamma', 'clPressure', 'Gamma', 'x', 'y', 'upper', 'Cp', 'Vt', 'minCp', 'stagnation', 'velocity', 'contains', 'geom', 'warnings'];
      add(g, 'result has all documented fields; x, y, upper, Cp, Vt have N entries', 'API contract', keys.every((k) => k in r) && [r.x, r.y, r.upper, r.Cp, r.Vt].every((a) => a.length === r.N), 'true', keys.filter((k) => !(k in r)).join() || 'ok');
      scalar(g, 'NACA 0012, alpha = 5, V = 1: cl = 0.6052 (the Stage 3b value, N = 160)', 'regression with 3b', r.cl, 0.6052, 5e-4);
      add(g, 'upper[] flags exactly the panels after the leading edge: half of N, and Cp min lies on the upper surface', 'bookkeeping', r.upper.filter(Boolean).length === 80 && r.upper[r.Cp.indexOf(Math.min(...r.Cp))] === true, '80, true', `${r.upper.filter(Boolean).length}`);
      add(g, 'front stagnation point is on the LOWER surface just behind the nose at alpha = 5 (y < 0, 0 < x < 0.02)', 'Anderson Ch. 4: positive alpha moves the stagnation point under the nose', r.stagnation.y < 0 && r.stagnation.x > 0 && r.stagnation.x < 0.02, 'true', `(${r.stagnation.x.toFixed(4)}, ${r.stagnation.y.toFixed(4)})`);
      const a0 = A.analyze({ airfoil: 'naca0012', alpha: 0 });
      add(g, 'at alpha = 0 on the symmetric 0012 the stagnation point is at the nose (x < 2e-3, |y| < 1e-3)', 'symmetry', a0.stagnation.x < 2e-3 && Math.abs(a0.stagnation.y) < 1e-3, 'true', `(${a0.stagnation.x.toFixed(5)}, ${a0.stagnation.y.toFixed(5)})`);
      // field velocity just OUTSIDE the surface at the stagnation point is small. Not ON the surface: the stagnation
      // point interpolated between control points lies near a panel junction, where constant-strength panels have a
      // logarithmic velocity singularity (measured |V|/V = 1.6 at 1e-5 chord from it, 0.04 at 1e-4 and beyond).
      let ib = 0, bd = Infinity;
      for (let i = 0; i < r.N; i++) { const d = Math.hypot(r.x[i] - r.stagnation.x, r.y[i] - r.stagnation.y); if (d < bd) { bd = d; ib = i; } }
      const vs = r.velocity(r.stagnation.x + 2e-4 * r.geom.nx[ib], r.stagnation.y + 2e-4 * r.geom.ny[ib]);
      bound(g, 'field velocity() 2e-4 chord outside the surface at the stagnation point: |V|/V small', 'consistency of the Vt sign change with velocity(); measured 0.04', Math.hypot(vs.u, vs.v) / r.V, 0.1, '<= 0.1');
      const vj = r.velocity(r.stagnation.x + 1e-5 * r.geom.nx[ib], r.stagnation.y + 1e-5 * r.geom.ny[ib]);
      add(g, 'DOCUMENTED: velocity() within ~1e-5 chord of a panel junction is unreliable (log singularity of constant panels; here |V|/V > 1 at a stagnation point). Stage 4 must stop streamlines a little outside the surface', 'panel-method limitation', Math.hypot(vj.u, vj.v) / r.V > 1, '> 1', (Math.hypot(vj.u, vj.v) / r.V).toFixed(2));
      const far = r.velocity(40, 0);
      scalar(g, 'far field (40 chords downstream-ish): |V| -> V', 'uniform stream + decaying circulation', Math.hypot(far.u, far.v), 1, 4e-3);
      add(g, 'warnings: always the inviscid caveat; |alpha| > 15 deg adds a stall warning', 'honest API', r.warnings.length === 2 && A.analyze({ airfoil: 'naca0012', alpha: deg(18) }).warnings.length === 3, '2 and 3', `${r.warnings.length} and ${A.analyze({ airfoil: 'naca0012', alpha: deg(18) }).warnings.length}`);
      const cg = A.naca4('4412', 100);
      add(g, 'a geometry object is accepted; forcing the vortex method on an even-N geometry throws (the 3b guard)', 'API', throws(() => A.analyze({ airfoil: cg, alpha: deg(2), method: 'vortex' })) && A.analyze({ airfoil: cg, alpha: deg(2) }).id === 'custom', 'true', 'checked');
      const rj = A.analyze({ airfoil: 'joukowski-sym', alpha: deg(5) }), exj = A.joukowski(161, { ex: 0.09 }).exact(deg(5));
      scalar(g, 'Joukowski preset through analyze(): cl vs exact', 'conformal map', rj.cl / exj.cl, 1, 3e-4);
      add(g, 'analyze() reports Gamma consistent with clGamma: cl = 2 Gamma/(V c) (HS)', 'Kutta-Joukowski', Math.abs(2 * r.Gamma / (r.V * r.chord) - r.clGamma) < 1e-12, 'true', (2 * r.Gamma / (r.V * r.chord) - r.clGamma).toExponential(1));
      const r2 = A.analyze({ airfoil: 'naca2412', alpha: deg(5), V: 20 });
      scalar(g, 'cl does not depend on V (V = 20 vs V = 1, NACA 2412)', 'nondimensionalisation', r2.cl, A.analyze({ airfoil: 'naca2412', alpha: deg(5) }).cl, 1e-12);
    }

    // ========================================================================
    // Y. liftCurve()
    // ========================================================================
    {
      const g = 'Y. liftCurve()';
      const als = [-4, -2, 0, 2, 4, 6, 8, 10];
      const lc = A.liftCurve('naca2412', { alphasDeg: als });
      add(g, 'cl[] equals analyze().cl at every angle (same code path)', 'consistency', als.every((d, i) => Math.abs(lc.cl[i] - A.analyze({ airfoil: 'naca2412', alpha: deg(d) }).cl) < 1e-12), 'true', 'checked');
      const l0 = A.liftCurve('naca0012', { alphasDeg: [-4, -2, 2, 4] });
      bound(g, 'NACA 0012: cl(alpha) + cl(-alpha) = 0', 'symmetry', Math.max(Math.abs(l0.cl[0] + l0.cl[3]), Math.abs(l0.cl[1] + l0.cl[2])), 1e-10);
      scalar(g, 'NACA 0012 lift slope / 2 pi = 1.10 (thickness raises it above the thin-airfoil 1; 1 + 0.77 t/c = 1.092)', 'Abbott & von Doenhoff approximation; measured 1.1016', A.liftCurve('naca0012').slopeOver2pi, 1.10, 0.012);
      for (const id of ['naca2412', 'naca4412', 'naca23012']) {
        const code = id.slice(4), c = A.liftCurve(id), thin = A.thinAirfoilAlphaL0(code) * 180 / Math.PI;
        scalar(g, `${id}: zero-lift angle from the sweep (deg) vs thin airfoil theory`, 'Anderson Ch. 4; panel value 0.07-0.14 deg more negative from thickness', c.alphaL0 * 180 / Math.PI, thin, 0.2);
        scalar(g, `${id}: lift slope / 2 pi is about 1.10`, 'measured 1.097-1.101', c.slopeOver2pi, 1.1, 0.012);
      }
      // linearity: cl is exactly linear in (cos a, sin a), so over -4..10 deg the line is a very good but not exact fit
      let res = 0; const cc = A.liftCurve('naca2412');
      cc.alphaDeg.forEach((d, i) => { res = Math.max(res, Math.abs(cc.cl[i] - cc.slope * (deg(d) - cc.alphaL0))); });
      bound(g, 'NACA 2412: cl(alpha) over -4..10 deg deviates from its straight-line fit by', 'potential-flow lift is linear in sin and cos alpha', res, 5e-3, '<= 5e-3');
      const lj = A.liftCurve('joukowski-sym', { alphasDeg: [-2, 2] }), e1 = A.joukowski(161, { ex: 0.09 });
      const exSlope = (e1.exact(deg(2)).cl - e1.exact(deg(-2)).cl) / (2 * deg(2));
      scalar(g, 'Joukowski preset: lift slope from liftCurve() vs exact (two points +-2 deg)', 'conformal map', lj.slope / exSlope, 1, 5e-4);
      add(g, 'liftCurve reports which method and panel count it used', 'API', lj.method === 'vortex' && lj.N === 161 && lc.method === 'hess-smith' && lc.N === 160, 'vortex/161, hess-smith/160', `${lj.method}/${lj.N}, ${lc.method}/${lc.N}`);
    }

    // ========================================================================
    // Z. Is the default panel count adequate?
    // ========================================================================
    {
      const g = 'Z. Default panel count (N = 160, Joukowski 161)';
      for (const id of ids) {
        const a = A.analyze({ airfoil: id, alpha: deg(5) }), b = A.analyze({ airfoil: id, alpha: deg(5), N: id === 'joukowski-sym' ? 321 : 320 });
        const d = Math.abs(a.cl - b.cl) / Math.abs(b.cl);
        results.convergence.push({ body: `default N vs 2N, |cl difference|/cl, alpha = 5: ${id}`, N: a.N, err: d, order: NaN });
        bound(g, `${id}: cl(default N) vs cl(2N) at alpha = 5, relative difference`, 'self-convergence', d, id === 'flatplate' ? 5e-3 : 3e-3, id === 'flatplate' ? '<= 5e-3' : '<= 3e-3');
      }
    }

    return results;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
