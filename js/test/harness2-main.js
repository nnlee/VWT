/* harness2-main.js -- runs Stage 1 (regression) + Stage 2 tests, draws Stage 2 plots */
(function () {
  'use strict';
  const Aero = window.Aero, F = Aero.Flow, P = Aero.Plot, TWO_PI = 2 * Math.PI;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- tests
  const s1 = Aero.runStage1Tests().map((r) => Object.assign(r, { group: '[Stage 1] ' + r.group }));
  const s2 = Aero.runStage2Tests();
  const results = s2.concat(s1);
  const failed = results.filter((r) => !r.pass);
  const groups = {};
  results.forEach((r) => (groups[r.group] = groups[r.group] || []).push(r));

  console.log('%cSTAGE 2 PHYSICS TESTS (+ Stage 1 regression)', 'font-weight:bold;font-size:14px');
  for (const [g, rs] of Object.entries(groups)) {
    const bad = rs.filter((r) => !r.pass).length;
    console.groupCollapsed(`%c${bad ? '✗' : '✓'} ${g}  (${rs.length - bad}/${rs.length})`, `color:${bad ? '#c00' : '#080'}`);
    rs.forEach((r) => console.log(`${r.pass ? '✓' : '✗'} ${r.name}\n     expected: ${r.expected}\n     actual:   ${r.actual}\n     ref: ${r.ref}`));
    console.groupEnd();
  }
  console.log(`%c${results.length - failed.length}/${results.length} passed (Stage 2 alone: ${s2.filter((r) => r.pass).length}/${s2.length})`, `font-weight:bold;color:${failed.length ? '#c00' : '#080'}`);
  if (failed.length) console.table(failed.map(({ group, name, expected, actual }) => ({ group, name, expected, actual })));

  const banner = $('banner');
  banner.textContent = failed.length
    ? `✗ ${failed.length} of ${results.length} tests FAILED`
    : `✓ All ${results.length} tests passed (Stage 2: ${s2.length}, Stage 1 regression: ${s1.length})`;
  banner.className = failed.length ? 'bad' : 'good';
  let html = '';
  for (const [g, rs] of Object.entries(groups)) {
    const bad = rs.filter((r) => !r.pass).length;
    html += `<details ${bad ? 'open' : ''}><summary class="${bad ? 'bad' : 'good'}">${bad ? '✗' : '✓'} ${g} — ${rs.length - bad}/${rs.length}</summary><table>
      <tr><th></th><th>Test</th><th>Expected</th><th>Actual</th><th>Reference</th></tr>`;
    rs.forEach((r) => (html += `<tr class="${r.pass ? '' : 'fail'}"><td>${r.pass ? '✓' : '✗'}</td><td>${r.name}</td><td>${r.expected}</td><td>${r.actual}</td><td>${r.ref}</td></tr>`));
    html += '</table></details>';
  }
  $('results').innerHTML = html;

  // ---------------------------------------------------------------- Rankine oval
  const V = 20, Lam = 30, a = 2;
  const rk = Aero.Presets.rankineOval({ V, Lambda: Lam, a });
  const RA = Aero.Analytic.rankine({ V, Lambda: Lam, a });

  // outline of psi = 0, found by bisection along rays (plot only)
  function outline() {
    const pts = [];
    const rad = (phi) => { // psi < 0 inside, > 0 outside for 0 < phi < pi
      let lo = 1e-6, hi = 10 * RA.xs;
      for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (F.psi(rk, m * Math.cos(phi), m * Math.sin(phi)) < 0) lo = m; else hi = m; }
      return 0.5 * (lo + hi);
    };
    for (let d = 0.5; d < 180; d += 1) { const p = Aero.deg(d), r = rad(p); pts.push([r * Math.cos(p), r * Math.sin(p)]); }
    const lower = pts.map(([x, y]) => [x, -y]).reverse();
    return pts.concat(lower);
  }

  (function () {
    const c = $('rkStream'), ctx = c.getContext('2d');
    const view = P.makeView(c, -6, 6, -3.5, 3.5);
    P.clear(ctx, view);
    const psi = (x, y) => F.psi(rk, x, y);
    const levels = []; for (let k = -9; k <= 9; k++) if (k) levels.push(k * 4);
    const opts = { n: 260, color: '#1f5fa8', maxCellRange: Lam / 2 };      // skip the atan2 jump inside the body
    P.contour(ctx, view, psi, levels, opts);
    const o = outline();
    ctx.beginPath(); o.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, view.px(x), view.py(y))); ctx.closePath();
    ctx.fillStyle = '#e8e8e8'; ctx.fill();
    P.contour(ctx, view, psi, [0], { n: 260, color: '#d22', lineWidth: 2.5, maxCellRange: Lam / 2 });
    ctx.fillStyle = '#000';
    P.dot(ctx, view, -a, 0, '#000', 'source'); P.dot(ctx, view, a, 0, '#000', 'sink');
    for (const [x, y] of [[RA.xs, 0], [-RA.xs, 0], [0, RA.h], [0, -RA.h]]) P.dot(ctx, view, x, y, '#080');
  })();

  (function () {
    const x = [], y = [], xa = [];
    for (let d = 1; d < 180; d += 1) {
      const p = Aero.deg(d);
      let lo = 1e-6, hi = 10 * RA.xs;
      for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (F.psi(rk, m * Math.cos(p), m * Math.sin(p)) < 0) lo = m; else hi = m; }
      const r = 0.5 * (lo + hi);
      x.push(r * Math.cos(p)); y.push(F.cp(rk, r * Math.cos(p), r * Math.sin(p)));
    }
    P.xy($('rkCp'), [{ x, y, color: '#d22', label: 'Cp on upper surface (superposition)' },
      { x: [-RA.xs, RA.xs], y: [1, 1], color: '#bbb' },
      { x: [0], y: [RA.CpTop], kind: 'points', color: '#080', label: 'analytic Cp at shoulder (0,h)' }],
    { xmin: -3, xmax: 3, ymin: -1.2, ymax: 1.4, invertY: true, xlabel: 'x', ylabel: 'Cp (negative up)',
      xticks: [-3, -2, -1, 0, 1, 2, 3], yticks: [-1, -0.5, 0, 0.5, 1] });
  })();

  // ---------------------------------------------------------------- Rotating cylinder
  const Vc = 30, Rc = 0.8;
  const states = {};
  for (const [id, g] of [['rc05', 0.5], ['rc10', 1], ['rc15', 1.5]]) {
    const Gam = 4 * Math.PI * Vc * Rc * g;
    const fl = Aero.Presets.rotatingCylinder({ V: Vc, R: Rc, Gamma: Gam });
    const A = Aero.Analytic.rotatingCylinder({ V: Vc, R: Rc, Gamma: Gam });
    states[id] = { g, fl, A, Gam };
    const c = $(id), ctx = c.getContext('2d');
    const view = P.makeView(c, -3 * Rc, 3 * Rc, -3.1 * Rc, 2 * Rc);   // extra room below: the g=1.5 stagnation point is at y = -2.618R
    P.clear(ctx, view);
    const psi = (x, y) => F.psi(fl, x, y);
    const pb = (Gam / TWO_PI) * Math.log(Rc);
    const levels = []; for (let k = -12; k <= 12; k++) if (k) levels.push(pb + k * 0.2 * Vc * Rc);
    P.contour(ctx, view, psi, levels, { n: 220, color: '#1f5fa8' });
    P.disc(ctx, view, 0, 0, Rc, '#e8e8e8');
    // Draw the special contours only OUTSIDE the body (inside the cylinder the doublet's
    // interior flow is not physical). Clip region = whole canvas minus the disc.
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, view.W, view.H);
    ctx.arc(view.px(0), view.py(0), Rc * view.s, 0, TWO_PI, true); ctx.clip();
    P.contour(ctx, view, psi, [pb], { n: 220, color: '#d22', lineWidth: 2 });       // body streamline value
    // the stagnation streamline (psi through the stagnation point) for g>1 outlines the trapped loop
    if (g > 1) { const s = A.stagnation[0]; P.contour(ctx, view, psi, [psi(s.x, s.y)], { n: 220, color: '#d80', lineWidth: 1.5 }); }
    ctx.restore();
    P.disc(ctx, view, 0, 0, Rc, null, '#000', true);
    for (const s of A.stagnation) P.dot(ctx, view, s.x, s.y, '#080');
  }

  (function () {
    const series = [];
    const cols = { rc05: '#d22', rc10: '#1a7', rc15: '#27c' };
    const th = Array.from({ length: 361 }, (_, i) => i);
    for (const [id, st] of Object.entries(states)) {
      series.push({ x: th, y: th.map((d) => st.A.cp(Aero.deg(d))), color: '#bbb' });
      const xs = [], ys = [];
      for (let d = 0; d <= 360; d += 10) { const t = Aero.deg(d); xs.push(d); ys.push(F.cp(st.fl, Rc * Math.cos(t), Rc * Math.sin(t))); }
      series.push({ x: xs, y: ys, kind: 'points', color: cols[id], label: `g = ${st.g}` });
    }
    P.xy($('rcCp'), series, { xmin: 0, xmax: 360, ymin: -14, ymax: 2, invertY: true, xlabel: 'θ (deg)', ylabel: 'Cp (negative up)',
      xticks: [0, 45, 90, 135, 180, 225, 270, 315, 360], yticks: [-14, -12, -10, -8, -6, -4, -2, 0, 1] });
  })();

  // lift table: numeric vs closed-form
  (function () {
    const rho = 1.225, q = 0.5 * rho * Vc * Vc;
    let t = '<table><tr><th>g = Γ/(4πVR)</th><th>Γ (m²/s)</th><th>cl from ∮Cp sinθ</th><th>Γ/(VR)</th><th>L′ from pressure (N/m)</th><th>ρVΓ (N/m)</th><th>cd from ∮Cp cosθ</th></tr>';
    for (const g of [0, 0.5, 1, 1.5]) {
      const Gam = 4 * Math.PI * Vc * Rc * g, fl = Aero.Presets.rotatingCylinder({ V: Vc, R: Rc, Gamma: Gam });
      let Is = 0, Ic = 0; const N = 1440;
      for (let k = 0; k < N; k++) { const th = TWO_PI * k / N, cp = F.cp(fl, Rc * Math.cos(th), Rc * Math.sin(th)); Is += cp * Math.sin(th); Ic += cp * Math.cos(th); }
      Is *= TWO_PI / N; Ic *= TWO_PI / N;
      t += `<tr><td>${g}</td><td>${Gam.toFixed(3)}</td><td>${(-0.5 * Is).toFixed(6)}</td><td>${(Gam / (Vc * Rc)).toFixed(6)}</td><td>${(-q * Rc * Is).toFixed(4)}</td><td>${(rho * Vc * Gam).toFixed(4)}</td><td>${(-0.5 * Ic).toExponential(2)}</td></tr>`;
    }
    $('liftTable').innerHTML = '<h2>Lift: pressure integration vs Kutta–Joukowski (V = 30 m/s, R = 0.8 m, ρ = 1.225 kg/m³)</h2>' + t + '</table><div class="cap">The 3rd/4th columns, and the 5th/6th columns, must agree. cd must be ≈ 0.</div>';
  })();
})();
