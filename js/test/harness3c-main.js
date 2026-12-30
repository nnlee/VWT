/* harness3c-main.js -- runs the Stage 3c tests and draws the diagnostic plots */
(function () {
  'use strict';
  const Aero = window.Aero, P = Aero.Panels, A = Aero.Airfoils, PL = Aero.Plot, deg = Aero.deg;
  const $ = (id) => document.getElementById(id);

  const results = Aero.runStage3cTests();
  Aero.renderReport('STAGE 3c TESTS (airfoil presets and API)', results, { banner: $('banner'), results: $('results') });

  let t = '<table><tr><th>case</th><th>N panels</th><th>error</th><th>observed order</th></tr>';
  results.convergence.forEach((r) => (t += `<tr><td>${r.body}</td><td>${r.N}</td><td>${r.err.toExponential(3)}</td><td>${isNaN(r.order) ? '–' : r.order.toFixed(2)}</td></tr>`));
  $('convTable').innerHTML = t + '</table>';

  const colors = { naca0012: '#27c', naca2412: '#d22', naca4412: '#2a2', naca23012: '#e80', flatplate: '#888', 'joukowski-sym': '#a3a' };

  // ------------------------------------------------------------------ gallery of the presets, via analyze()
  A.list().forEach((p) => {
    const cell = document.createElement('div'); cell.className = 'cell';
    const c = document.createElement('canvas'); c.width = 320; c.height = 180;
    const cap = document.createElement('div'); cap.className = 'cap';
    cell.appendChild(c); cell.appendChild(cap); $('gallery').appendChild(cell);
    const r = A.analyze({ airfoil: p.id, alpha: deg(5) }), g = r.geom, ctx = c.getContext('2d'), view = PL.makeView(c, -0.2, 1.2, -0.3, 0.3);
    PL.clear(ctx, view);
    const bounds = { xmin: -0.25, xmax: 1.25, ymin: -0.32, ymax: 0.32 };
    for (let y = -0.27; y <= 0.271; y += 0.03) {
      const tr = Aero.Streamlines.trace(r.velocity, -0.2, y, { ds: 0.005, maxSteps: 2500, bounds, stop: (x, yy) => g.contains(x, yy) });
      PL.polyline(ctx, view, tr.x, tr.y, { color: '#1f5fa8', lineWidth: 0.8 });
    }
    ctx.beginPath(); for (let i = 0; i < g.N; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, view.px(g.x[i]), view.py(g.y[i]));
    ctx.closePath(); ctx.fillStyle = '#e8e8e8'; ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.2; ctx.stroke();
    PL.dot(ctx, view, r.stagnation.x, r.stagnation.y, '#d22');
    cap.innerHTML = `<b>${p.label}</b> (${r.method}, N = ${r.N}): cl = ${r.cl.toFixed(3)}, Cp<sub>min</sub> = ${r.minCp.value.toFixed(2)}. Red dot: front stagnation point. ${p.note}.`;
  });

  // ------------------------------------------------------------------ lift curves
  (function () {
    const als = [-6, -4, -2, 0, 2, 4, 6, 8, 10, 12], series = [];
    A.list().forEach((p) => {
      const lc = A.liftCurve(p.id, { alphasDeg: als });
      series.push({ x: als, y: lc.cl, color: colors[p.id] });
      series.push({ x: als, y: lc.cl, kind: 'points', color: colors[p.id], label: p.label });
    });
    series.push({ x: [-6, 12], y: [-6, 12].map((d) => 2 * Math.PI * deg(d)), color: '#000', label: '2π α (thin, symmetric)' });
    PL.xy($('clAll'), series, { xmin: -8, xmax: 14, ymin: -1, ymax: 2, xlabel: 'α (deg)', ylabel: 'cl', xticks: [-6, 0, 6, 12], yticks: [-1, 0, 1, 2] });
    $('clAllCap').textContent = 'Every preset gives a straight line (potential flow has no stall). Camber shifts the line left (zero-lift angle < 0). Thickness steepens it: the plate (2% thick, grey) is closest to 2π (black), 12%-thick sections are about 10% steeper.';
  })();

  // ------------------------------------------------------------------ Cp of the four NACA presets at alpha = 5
  (function () {
    const series = [];
    ['naca0012', 'naca2412', 'naca4412', 'naca23012'].forEach((id) => {
      const r = A.analyze({ airfoil: id, alpha: deg(5) });
      series.push({ x: Array.from(r.x), y: Array.from(r.Cp), kind: 'points', color: colors[id], label: `${id.replace('naca', 'NACA ')}  cl = ${r.cl.toFixed(2)}` });
    });
    PL.xy($('cpAll'), series, { xmin: 0, xmax: 1, ymin: -3, ymax: 1.2, invertY: true, xlabel: 'x/c', ylabel: 'Cp (negative up)', xticks: [0, 0.25, 0.5, 0.75, 1], yticks: [-3, -2, -1, 0, 1] });
    $('cpAllCap').textContent = 'Cp at α = 5° (upper and lower surfaces overlaid). More camber: larger gap between the curves (more lift) and a lower suction peak. 23012 has its camber far forward, so its loading is concentrated near the nose.';
  })();

  // ------------------------------------------------------------------ Joukowski
  (function () {
    const al = deg(5), r = A.analyze({ airfoil: 'joukowski-sym', alpha: al }), ex = r.geom.exact(al);
    const e = Array.from({ length: r.N }, (_, i) => ex.CpAt(i)), x = Array.from(r.x), ord = x.map((_, i) => i).sort((a, b) => x[a] - x[b]);
    // exact curve: upper and lower surface separately so the line does not jump
    const up = ord.filter((i) => r.upper[i]), lo = ord.filter((i) => !r.upper[i]);
    PL.xy($('jkCp'), [
      { x: up.map((i) => x[i]), y: up.map((i) => e[i]), color: '#999', label: 'exact (conformal map)' },
      { x: lo.map((i) => x[i]), y: lo.map((i) => e[i]), color: '#999' },
      { x: x, y: Array.from(r.Cp), kind: 'points', color: '#a3a', label: `vortex panels, N = ${r.N}` }],
    { xmin: 0, xmax: 1, ymin: -2.5, ymax: 1.2, invertY: true, xlabel: 'x/c', ylabel: 'Cp (negative up)', xticks: [0, 0.25, 0.5, 0.75, 1], yticks: [-2, -1, 0, 1] });
    let me = 0; for (let i = 0; i < r.N; i++) me = Math.max(me, Math.abs(r.Cp[i] - e[i]));
    $('jkCpCap').textContent = `Symmetric Joukowski airfoil (cusped trailing edge), α = 5°. Exact cl = ${ex.cl.toFixed(4)}; panels give ${r.cl.toFixed(4)} (pressure integration). Largest Cp error ${me.toFixed(3)}. (The grey exact curve is hidden under the dots because they agree to the line width.)`;

    // cl error vs N for both methods
    const Ns = [40, 80, 160, 320, 640], hsE = [], voE = [];
    for (const n of Ns) {
      const gh = A.joukowski(n, { ex: 0.09 }), gv = A.joukowski(n + 1, { ex: 0.09 });
      hsE.push(Math.log10(Math.abs(P.solveHessSmith(gh, { V: 1, alpha: al }).cl / gh.exact(al).cl - 1)));
      voE.push(Math.log10(Math.abs(P.solveVortex(gv, { V: 1, alpha: al, dropRow: Math.floor(3 * (n + 1) / 4) }).clp / gv.exact(al).cl - 1)));
    }
    const lx = Ns.map(Math.log10);
    PL.xy($('jkErr'), [
      { x: lx, y: hsE, kind: 'points', color: '#d22', label: 'Hess–Smith (cl from Γ)' }, { x: lx, y: hsE, color: '#d22' },
      { x: lx, y: voE, kind: 'points', color: '#27c', label: 'vortex panels, odd N (cl from pressure)' }, { x: lx, y: voE, color: '#27c' }],
    { xmin: 1.5, xmax: 3, ymin: -5, ymax: -1, xlabel: 'log10 N', ylabel: 'log10 |cl error|', xticks: [1.6, 1.9, 2.2, 2.5, 2.8], yticks: [-5, -4, -3, -2, -1] });
    $('jkErrCap').textContent = 'Why analyze() switches method for the cusped airfoil: at a zero-angle trailing edge Hess–Smith (red) converges slowly and is about 3% off at N = 160, while vortex panels (blue) are more than 100 times better at N = 160. Both are fine for the NACA presets, whose trailing edge has a finite angle.';
  })();
})();
