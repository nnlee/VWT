/* harness3a-main.js -- runs the Stage 3a tests and draws the diagnostic plots */
(function () {
  'use strict';
  const Aero = window.Aero, P = Aero.Panels, PL = Aero.Plot, F = Aero.Flow, TWO_PI = 2 * Math.PI;
  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------ tests
  const results = Aero.runStage3aTests();
  Aero.renderReport('STAGE 3a TESTS (source panels)', results, { banner: $('banner'), results: $('results') });

  let t = '<table><tr><th>body</th><th>N panels</th><th>max Cp error</th><th>observed order (log2 of error ratio)</th></tr>';
  results.convergence.forEach((r) => (t += `<tr><td>${r.body}</td><td>${r.N}</td><td>${r.err.toExponential(3)}</td><td>${isNaN(r.order) ? '–' : r.order.toFixed(2)}</td></tr>`));
  $('convTable').innerHTML = t + '</table><div class="cap">A second-order method has order ≈ 2: doubling N cuts the error by about 4.</div>';

  // ------------------------------------------------------------------ helpers
  const deg360 = (x, y) => { let d = Math.atan2(y, x) * 180 / Math.PI; return d < 0 ? d + 360 : d; };
  const ticks360 = [0, 45, 90, 135, 180, 225, 270, 315, 360];
  function drawBody(ctx, view, g, fill) {
    const xs = Array.from(g.x), ys = Array.from(g.y);
    ctx.beginPath(); xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, view.px(x), view.py(ys[i]))); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    PL.polyline(ctx, view, xs, ys, { color: '#000', lineWidth: 1.5 });
  }

  // ------------------------------------------------------------------ circle geometry + streamlines
  (function () {
    const c = $('cirGeo'), ctx = c.getContext('2d'), view = PL.makeView(c, -3.3, 3.3, -2, 2);
    PL.clear(ctx, view);
    const sol = P.solveSource(P.circle(1, 24), { V: 1, alpha: 0 }), g = sol.geom, cyl = Aero.Presets.cylinder({ V: 1, R: 1 });
    const bounds = { xmin: -3.4, xmax: 3.4, ymin: -2.2, ymax: 2.2 };
    for (let y = -1.5; y < 1.6; y += 0.2) {
      const ex = Aero.Streamlines.trace((x, yy) => F.velocity(cyl, x, yy), -3.3, y, { ds: 0.02, bounds, stop: (x, yy) => x * x + yy * yy < 0.98 });
      PL.polyline(ctx, view, ex.x, ex.y, { color: '#aaa', dash: [4, 4] });
      const pn = Aero.Streamlines.trace(sol.velocity, -3.3, y, { ds: 0.02, bounds, stop: (x, yy) => g.contains(x, yy) });
      PL.polyline(ctx, view, pn.x, pn.y, { color: '#1f5fa8', lineWidth: 1.2 });
    }
    drawBody(ctx, view, g, '#e8e8e8');
    ctx.strokeStyle = '#e80'; ctx.lineWidth = 1.5;
    for (let j = 0; j < g.N; j++) {
      ctx.beginPath(); ctx.moveTo(view.px(g.xc[j]), view.py(g.yc[j]));
      ctx.lineTo(view.px(g.xc[j] + 0.18 * g.nx[j]), view.py(g.yc[j] + 0.18 * g.ny[j])); ctx.stroke();
      PL.dot(ctx, view, g.xc[j], g.yc[j], '#e80');
    }
  })();

  // ------------------------------------------------------------------ circle Cp and lambda
  (function () {
    const th = Array.from({ length: 361 }, (_, i) => i), series = [{ x: th, y: th.map((d) => 1 - 4 * Math.sin(Aero.deg(d)) ** 2), color: '#999', label: 'exact 1 − 4 sin²θ' }];
    for (const [N, col] of [[12, '#d22'], [48, '#27c']]) {
      const sol = P.solveSource(P.circle(1, N), { V: 1 }), g = sol.geom;
      series.push({ x: Array.from(g.xc, (x, i) => deg360(x, g.yc[i])), y: Array.from(sol.Cp), kind: 'points', color: col, label: `panels N = ${N}` });
    }
    PL.xy($('cirCp'), series, { xmin: 0, xmax: 360, ymin: -3.5, ymax: 1.5, invertY: true, xlabel: 'θ (deg)', ylabel: 'Cp (negative up)', xticks: ticks360, yticks: [-3, -2, -1, 0, 1] });

    const sol = P.solveSource(P.circle(1, 48), { V: 1 }), g = sol.geom;
    PL.xy($('cirLam'), [
      { x: th, y: th.map((d) => -2 * Math.cos(Aero.deg(d))), color: '#999', label: 'exact −2V cos θ' },
      { x: Array.from(g.xc, (x, i) => deg360(x, g.yc[i])), y: Array.from(sol.lambda), kind: 'points', color: '#27c', label: 'panels N = 48' }],
    { xmin: 0, xmax: 360, ymin: -2.5, ymax: 2.5, xlabel: 'θ (deg)', ylabel: 'λ', xticks: ticks360, yticks: [-2, -1, 0, 1, 2] });
  })();

  // ------------------------------------------------------------------ ellipse Cp
  (function () {
    const a = 2, b = 0.5, k = b / a, N = 120;
    const phis = Array.from({ length: 361 }, (_, i) => Aero.deg(i)), xs = phis.map((p) => a * Math.cos(p));
    for (const [id, alpha] of [['ellCp', 0], ['ellCpB', Math.PI / 2]]) {
      const sol = P.solveSource(P.ellipse(a, b, N), { V: 1, alpha });
      const ex = alpha === 0
        ? phis.map((p) => 1 - (((1 + k) * Math.abs(Math.sin(p))) / Math.hypot(Math.sin(p), k * Math.cos(p))) ** 2)
        : phis.map((p) => 1 - (((1 + 1 / k) * Math.abs(Math.cos(p))) / Math.hypot(Math.cos(p), Math.sin(p) / k)) ** 2);
      PL.xy($(id), [{ x: xs, y: ex, color: '#999', label: 'exact' }, { x: Array.from(sol.geom.xc), y: Array.from(sol.Cp), kind: 'points', color: '#d22', label: 'panels N = 120' }],
        { xmin: -2.2, xmax: 2.2, ymin: alpha === 0 ? -1 : -26, ymax: alpha === 0 ? 1.5 : 3, invertY: true, xlabel: 'x', ylabel: 'Cp (negative up)',
          xticks: [-2, -1, 0, 1, 2], yticks: alpha === 0 ? [-1, -0.5, 0, 0.5, 1] : [-24, -20, -16, -12, -8, -4, 0] });
    }
  })();

  // ------------------------------------------------------------------ ellipse at 10 degrees
  (function () {
    const a = 2, b = 0.5, al = Aero.deg(10), N = 120;
    const c = $('ellAoA'), ctx = c.getContext('2d'), view = PL.makeView(c, -4, 4, -2, 2);
    PL.clear(ctx, view);
    const sol = P.solveSource(P.ellipse(a, b, N), { V: 1, alpha: al }), g = sol.geom;
    const bounds = { xmin: -4.2, xmax: 4.2, ymin: -2.2, ymax: 2.2 };
    for (let y = -1.9; y < 2; y += 0.2) {
      const tr = Aero.Streamlines.trace(sol.velocity, -4, y, { ds: 0.02, bounds, stop: (x, yy) => g.contains(x, yy) });
      PL.polyline(ctx, view, tr.x, tr.y, { color: '#1f5fa8' });
    }
    drawBody(ctx, view, g, '#e8e8e8');
    const Fv = sol.force(), cl = (-Fv.fx * Math.sin(al) + Fv.fy * Math.cos(al)) / (2 * a), cd = (Fv.fx * Math.cos(al) + Fv.fy * Math.sin(al)) / (2 * a);
    // stagnation points = where the tangential velocity changes sign between adjacent panels
    const st = [];
    for (let i = 0; i < g.N; i++) { const j = (i + 1) % g.N; if (sol.Vt[i] * sol.Vt[j] < 0) st.push(`(${(0.5 * (g.xc[i] + g.xc[j])).toFixed(3)}, ${(0.5 * (g.yc[i] + g.yc[j])).toFixed(3)})`); }
    $('ellAoACap').textContent = `Ellipse at α = 10°, no Kutta condition. Computed stagnation points: ${st.join(' and ')}. The rear one is on the UPPER surface, short of the tail tip, so the flow wraps around the tail from below (the pattern is point-symmetric). Pressure-integrated cl = ${cl.toExponential(1)}, cd = ${cd.toExponential(1)}: zero, but this is guaranteed by the body's central symmetry and so is not a meaningful test (see group M). A real airfoil needs the flow to leave the sharp tail smoothly: that is the Kutta condition, Stage 3b.`;
  })();
})();
