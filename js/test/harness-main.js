/* harness-main.js -- runs the Stage 1 tests, prints to console + page, draws plots */
(function () {
  'use strict';
  const Aero = window.Aero, F = Aero.Flow, P = Aero.Plot;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- tests
  const results = Aero.runStage1Tests();
  const failed = results.filter((r) => !r.pass);
  const groups = {};
  results.forEach((r) => (groups[r.group] = groups[r.group] || []).push(r));

  // console report
  console.log('%cSTAGE 1 PHYSICS TESTS', 'font-weight:bold;font-size:14px');
  for (const [g, rs] of Object.entries(groups)) {
    const bad = rs.filter((r) => !r.pass).length;
    console.groupCollapsed(`%c${bad ? '✗' : '✓'} ${g}  (${rs.length - bad}/${rs.length})`, `color:${bad ? '#c00' : '#080'}`);
    rs.forEach((r) => console.log(`${r.pass ? '✓' : '✗'} ${r.name}\n     expected: ${r.expected}\n     actual:   ${r.actual}\n     ref: ${r.ref}`));
    console.groupEnd();
  }
  console.log(`%c${results.length - failed.length}/${results.length} passed`, `font-weight:bold;color:${failed.length ? '#c00' : '#080'}`);
  if (failed.length) console.table(failed.map(({ group, name, expected, actual }) => ({ group, name, expected, actual })));

  // page report
  const banner = $('banner');
  banner.textContent = failed.length ? `✗ ${failed.length} of ${results.length} tests FAILED` : `✓ All ${results.length} tests passed`;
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

  // ---------------------------------------------------------------- plots
  const V = 1, R = 1;
  const cyl = Aero.Presets.cylinder({ V, R });
  const inside = (x, y) => x * x + y * y < R * R;

  // 1. cylinder streamlines
  (function () {
    const c = $('cylStream'), ctx = c.getContext('2d');
    const view = P.makeView(c, -3, 3, -2, 2);
    P.clear(ctx, view);
    const psi = (x, y) => F.psi(cyl, x, y);
    const levels = []; for (let k = -8; k <= 8; k++) if (k) levels.push(k * 0.25 * V * R);
    P.contour(ctx, view, psi, levels, { n: 240, color: '#1f5fa8' });
    P.disc(ctx, view, 0, 0, R, '#e8e8e8');                       // hide interior streamlines
    P.contour(ctx, view, psi, [0], { n: 240, color: '#d22', lineWidth: 2.5 });   // psi = 0
    P.disc(ctx, view, 0, 0, R, null, '#000', true);              // true circle, dashed
    ctx.fillStyle = '#000';
    P.dot(ctx, view, R, 0, '#000', '(R,0)'); P.dot(ctx, view, -R, 0, '#000', '(-R,0)');
    P.dot(ctx, view, 0, R, '#080', 'Cp=-3'); P.dot(ctx, view, 0, -R, '#080', 'Cp=-3');
  })();

  // 2. cylinder velocity vectors
  (function () {
    const c = $('cylVel'), ctx = c.getContext('2d');
    const view = P.makeView(c, -3, 3, -2, 2);
    P.clear(ctx, view);
    P.quiver(ctx, view, (x, y) => F.velocity(cyl, x, y), { nx: 30, maxSpeed: 2 * V, mask: (x, y) => inside(x, y) });
    P.disc(ctx, view, 0, 0, R, '#e8e8e8', '#000');
  })();

  // 3. Cp vs theta
  (function () {
    const th = [], cpA = [], thN = [], cpN = [];
    for (let d = 0; d <= 360; d += 1) { th.push(d); cpA.push(1 - 4 * Math.sin(Aero.deg(d)) ** 2); }
    for (let d = 0; d <= 360; d += 10) {
      const t = Aero.deg(d);
      thN.push(d); cpN.push(F.cp(cyl, R * Math.cos(t), R * Math.sin(t)));
    }
    P.xy($('cylCp'), [
      { x: th, y: cpA, color: '#888', label: 'analytical 1 - 4 sin²θ' },
      { x: thN, y: cpN, kind: 'points', color: '#d22', label: 'computed from superposition' },
    ], { xmin: 0, xmax: 360, ymin: -3.5, ymax: 1.5, invertY: true, xlabel: 'θ (deg)', ylabel: 'Cp  (negative up)',
         xticks: [0, 45, 90, 135, 180, 225, 270, 315, 360], yticks: [-3, -2, -1, 0, 1] });
  })();

  // 4. gallery of the four elementary flows + one superposition
  function gallery(id, flow, levels, opts) {
    const c = $(id), ctx = c.getContext('2d');
    const view = P.makeView(c, -3, 3, -2.2, 2.2);
    P.clear(ctx, view);
    P.contour(ctx, view, (x, y) => F.psi(flow, x, y), levels, Object.assign({ n: 200 }, opts));
    P.quiver(ctx, view, (x, y) => F.velocity(flow, x, y), { nx: 14, maxSpeed: opts.maxSpeed || 1, color: 'rgba(200,60,0,.65)' });
  }
  const lin = (a, b, n) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
  gallery('gUni', [Aero.uniform({ V: 1, alpha: Aero.deg(20) })], lin(-4, 4, 17), { maxSpeed: 1 });
  gallery('gSrc', [Aero.source({ strength: TWO_PI() })], lin(-7, 7, 15).map((k) => k * TWO_PI() / 16), { maxCellRange: Math.PI, maxSpeed: 1 });
  gallery('gVor', [Aero.vortex({ gamma: TWO_PI() })], lin(-1.5, 1.5, 13), { maxSpeed: 1 });
  gallery('gDbl', [Aero.doublet({ kappa: TWO_PI() })], [-1.5, -1, -0.7, -0.5, -0.35, -0.2, -0.1, 0, 0.1, 0.2, 0.35, 0.5, 0.7, 1, 1.5], { maxSpeed: 1 });
  gallery('gSV', [Aero.source({ strength: TWO_PI() }), Aero.vortex({ gamma: TWO_PI() })], lin(-2.5, 2.5, 17), { maxCellRange: Math.PI, maxSpeed: 1 });
  function TWO_PI() { return 2 * Math.PI; }
})();
