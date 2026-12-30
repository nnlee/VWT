/* report.js -- shared test-report renderer (console + page). Used from Stage 3 on;
 * the Stage 1/2 harnesses still carry their own copy (cosmetic duplication). */
(function (root) {
  'use strict';
  const Aero = (root.Aero = root.Aero || {});
  /** results: [{group,name,ref,pass,expected,actual}]; els: {banner, results} DOM elements */
  Aero.renderReport = function (title, results, els, summaryExtra) {
    const failed = results.filter((r) => !r.pass), groups = {};
    results.forEach((r) => (groups[r.group] = groups[r.group] || []).push(r));
    console.log('%c' + title, 'font-weight:bold;font-size:14px');
    for (const [g, rs] of Object.entries(groups)) {
      const bad = rs.filter((r) => !r.pass).length;
      console.groupCollapsed(`%c${bad ? '✗' : '✓'} ${g}  (${rs.length - bad}/${rs.length})`, `color:${bad ? '#c00' : '#080'}`);
      rs.forEach((r) => console.log(`${r.pass ? '✓' : '✗'} ${r.name}\n     expected: ${r.expected}\n     actual:   ${r.actual}\n     ref: ${r.ref}`));
      console.groupEnd();
    }
    console.log(`%c${results.length - failed.length}/${results.length} passed`, `font-weight:bold;color:${failed.length ? '#c00' : '#080'}`);
    if (failed.length) console.table(failed.map(({ group, name, expected, actual }) => ({ group, name, expected, actual })));
    els.banner.textContent = failed.length ? `✗ ${failed.length} of ${results.length} tests FAILED` : `✓ All ${results.length} tests passed${summaryExtra || ''}`;
    els.banner.className = failed.length ? 'bad' : 'good';
    let html = '';
    for (const [g, rs] of Object.entries(groups)) {
      const bad = rs.filter((r) => !r.pass).length;
      html += `<details ${bad ? 'open' : ''}><summary class="${bad ? 'bad' : 'good'}">${bad ? '✗' : '✓'} ${g} — ${rs.length - bad}/${rs.length}</summary><table>
        <tr><th></th><th>Test</th><th>Expected</th><th>Actual</th><th>Reference</th></tr>`;
      rs.forEach((r) => (html += `<tr class="${r.pass ? '' : 'fail'}"><td>${r.pass ? '✓' : '✗'}</td><td>${r.name}</td><td>${r.expected}</td><td>${r.actual}</td><td>${r.ref}</td></tr>`));
      html += '</table></details>';
    }
    els.results.innerHTML = html;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
