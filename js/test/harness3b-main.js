/* harness3b-main.js -- runs the Stage 3b tests and draws the diagnostic plots */
(function () {
  'use strict';
  const Aero = window.Aero, P = Aero.Panels, A = Aero.Airfoils, PL = Aero.Plot;
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------ tests
  const results = Aero.runStage3bTests();
  Aero.renderReport('STAGE 3b TESTS (lifting panels, Kutta condition)', results, { banner: $('banner'), results: $('results') });

  let t = '<table><tr><th>case</th><th>N panels</th><th>error</th><th>observed order (log2 of error ratio)</th></tr>';
  results.convergence.forEach((r) => {
    const label = r.body || r.case || '';
    t += `<tr><td>${label}</td><td>${r.N}</td><td>${r.err.toExponential(3)}</td><td>${isNaN(r.order) ? '–' : r.order.toFixed(2)}</td></tr>`;
  });
  $('convTable').innerHTML = t + '</table><div class="cap">Order 1 = first order (error halves when N doubles), order 2 = second order. ' +
    'Note the trailing-edge Cp rows: that error is small but nearly stuck. It is a property of the finite-angle trailing edge, not a bug (see the Cp-vs-exact plot below).</div>';

  // ------------------------------------------------------------------ helpers
  function fillBody(ctx, view, g, fill) {
    ctx.beginPath();
    for (let i = 0; i < g.N; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, view.px(g.x[i]), view.py(g.y[i]));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  const upperLower = (g) => { // split surface into upper (y >= 0 side of the chord line) and lower by panel index
    const up = [], lo = [];
    for (let i = 0; i < g.N; i++) (g.yc[i] >= 0 ? up : lo).push(i);
    return { up, lo };
  };

  // ------------------------------------------------------------------ NACA 2412 flow field
  const al = Aero.deg(5), g2412 = A.naca4('2412', 160);
  const hs = P.solveHessSmith(g2412, { V: 1, alpha: al });
  (function () {
    const c = $('afFlow'), ctx = c.getContext('2d'), view = PL.makeView(c, -0.35, 1.35, -0.4, 0.4);
    PL.clear(ctx, view);
    const bounds = { xmin: -0.4, xmax: 1.4, ymin: -0.45, ymax: 0.45 };
    for (let y = -0.38; y <= 0.381; y += 0.02) {
      const x0 = -0.33, y0 = y + 0.33 * Math.tan(al) * 0;       // start upstream, on a vertical line
      const tr = Aero.Streamlines.trace(hs.velocity, x0, y0, { ds: 0.004, maxSteps: 3000, bounds, stop: (x, yy) => g2412.contains(x, yy) });
      PL.polyline(ctx, view, tr.x, tr.y, { color: '#1f5fa8', lineWidth: 1 });
    }
    fillBody(ctx, view, g2412, '#e8e8e8');
    $('afFlowCap').textContent = `NACA 2412, α = 5°, ${g2412.N} panels. Γ = ${hs.Gamma.toFixed(4)} (V = 1, chord = ${hs.chord.toFixed(3)}), cl = 2Γ/(Vc) = ${hs.cl.toFixed(4)}. ` +
      'What to look for: the flow leaves the trailing edge smoothly (streamlines from above and below meet and leave tangentially), and the front stagnation point is on the lower surface, slightly behind the nose. ' +
      'Compare with Stage 3a: there the rear stagnation point sat on the upper surface and the flow wrapped around the tail.';
  })();

  // ------------------------------------------------------------------ Cp(x)
  (function () {
    const { up, lo } = upperLower(g2412), xc = Array.from(g2412.xc), Cp = Array.from(hs.Cp);
    PL.xy($('afCp'), [
      { x: up.map((i) => xc[i]), y: up.map((i) => Cp[i]), kind: 'points', color: '#d22', label: 'upper surface' },
      { x: lo.map((i) => xc[i]), y: lo.map((i) => Cp[i]), kind: 'points', color: '#27c', label: 'lower surface' }],
    { xmin: 0, xmax: 1, ymin: -3, ymax: 1.2, invertY: true, xlabel: 'x/c', ylabel: 'Cp (negative up)', xticks: [0, 0.25, 0.5, 0.75, 1], yticks: [-3, -2, -1, 0, 1] });
    const mn = Math.min(...Cp);
    $('afCpCap').textContent = `Minimum Cp = ${mn.toFixed(2)} on the upper surface near the nose (suction peak); the two curves meet at the trailing edge with equal Cp (Kutta). The area between the curves is the lift.`;
  })();

  // ------------------------------------------------------------------ cl vs alpha
  (function () {
    const codes = [['0012', '#27c'], ['2412', '#d22']], series = [];
    for (const [code, col] of codes) {
      const a0 = A.thinAirfoilAlphaL0(code), g = A.naca4(code, 160), xs = [], ys = [];
      for (let d = -6; d <= 12; d += 3) { xs.push(d); ys.push(P.solveHessSmith(g, { V: 1, alpha: Aero.deg(d) }).cl); }
      series.push({ x: [-6, 12], y: [-6, 12].map((d) => 2 * Math.PI * (Aero.deg(d) - a0)), color: col });
      series.push({ x: xs, y: ys, kind: 'points', color: col, label: `NACA ${code}` });
    }
    PL.xy($('afCl'), series, { xmin: -8, xmax: 14, ymin: -1, ymax: 1.8, xlabel: 'α (deg)', ylabel: 'cl', xticks: [-6, 0, 6, 12], yticks: [-1, -0.5, 0, 0.5, 1, 1.5] });
  })();

  // ------------------------------------------------------------------ Karman-Trefftz exact vs panels
  (function () {
    const V = 10, a4 = Aero.deg(4), N = 160, k = Aero.ktCase(N, V, a4), s = P.solveHessSmith(k.g, { V, alpha: a4 });
    const ex = Array.from({ length: N }, (_, i) => k.CpExact(i)), xc = Array.from(k.g.xc);
    const x0 = Math.min(...Array.from(k.g.x)), ch = k.chord, nx = (x) => (x - x0) / ch;
    // exact curve: use a dense solution (N = 1000) so the line is smooth
    const kd = Aero.ktCase(1000, V, a4), xd = Array.from(kd.g.xc, nx), ed = Array.from({ length: 1000 }, (_, i) => kd.CpExact(i));
    const order = xd.map((_, i) => i).sort((p, q) => xd[p] - xd[q]);
    PL.xy($('ktCp'), [
      { x: order.map((i) => xd[i]), y: order.map((i) => ed[i]), color: '#999', label: 'exact (conformal map)' },
      { x: xc.map(nx), y: Array.from(s.Cp), kind: 'points', color: '#d22', label: `Hess–Smith N = ${N}` }],
    { xmin: 0, xmax: 1, ymin: -4, ymax: 1.2, invertY: true, xlabel: 'x/c', ylabel: 'Cp (negative up)', xticks: [0, 0.25, 0.5, 0.75, 1], yticks: [-4, -3, -2, -1, 0, 1] });

    const c = $('ktGeo'), ctx = c.getContext('2d'), view = PL.makeView(c, -2.2, 2.2, -0.7, 0.7);
    PL.clear(ctx, view); fillBody(ctx, view, k.g, '#e8e8e8');
    PL.dot(ctx, view, k.g.x[0], k.g.y[0], '#d22', 'TE');
    const e = ex.map((v, i) => Math.abs(v - s.Cp[i])), iMax = e.indexOf(Math.max(...e));
    $('ktCap').textContent = `Kármán–Trefftz airfoil (exact solution known), trailing-edge angle ${k.TEangleDeg.toFixed(0)}°, α = 4°. Exact cl = ${k.cl.toFixed(4)}; panel cl from Γ = ${s.cl.toFixed(4)}, from pressure = ${s.clp.toFixed(4)}. ` +
      `Largest Cp error = ${e[iMax].toFixed(3)} on panel ${iMax} (of ${N}; panels 0 and ${N - 1} are the two trailing-edge panels). ` +
      'The exact speed at a finite-angle trailing edge is a stagnation point approached extremely slowly, and the panels there are tiny, so Cp on those two panels is the least accurate number in the method. Lift is not noticeably affected.';
  })();

  // ------------------------------------------------------------------ vortex panels: even vs odd N
  (function () {
    const V = 1, run = (N, opt) => { const g = A.naca4('0012', N), s = P.solveVortex(g, Object.assign({ V, alpha: Aero.deg(5) }, opt)); return { g, s }; };
    const e = run(160, { allowEven: true }), o = run(161);
    const draw = (id, r) => PL.xy($(id), [{ x: Array.from(r.g.xc), y: Array.from(r.s.gamma), color: '#27c' }],
      { xmin: 0, xmax: 1, ymin: -25, ymax: 25, xlabel: 'x/c (panel midpoint)', ylabel: 'γ', xticks: [0, 0.5, 1], yticks: [-20, -10, 0, 10, 20] });
    draw('gamEven', e); draw('gamOdd', o);
    const gm = (r) => Math.max(...Array.from(r.s.gamma).map(Math.abs));
    $('gamCap').textContent = `NACA 0012, α = 5°, pure vortex panels. Even N = 160: max |γ| = ${gm(e).toFixed(1)}, a saw-tooth, and pressure-integrated cl = ${e.s.clp.toFixed(3)} vs Γ-based cl = ${e.s.cl.toFixed(3)} (a ${(100 * (e.s.clp / e.s.cl - 1)).toFixed(0)}% error). ` +
      `Odd N = 161: max |γ| = ${gm(o).toFixed(2)}, smooth, clp = ${o.s.clp.toFixed(3)}, cl = ${o.s.cl.toFixed(3)}. ` +
      'Reason: with N even, γ_j = (−1)^j produces zero normal velocity at every control point, so the system has a hidden null mode that the Kutta row cannot remove. solveVortex refuses even N unless you pass allowEven. Hess–Smith has no such restriction.';
  })();
})();
