/* ============================================================================
 * airfoilapp.js -- wires the "Airfoils" tab (sidebar, results, Cp plot) and the tab switch.
 * The Build-a-flow tab (app.js) keeps working untouched; only one tab animates at a time.
 * ========================================================================== */
(function () {
  'use strict';
  const Aero = window.Aero, UI = Aero.UI, $ = (id) => document.getElementById(id);
  const view = new UI.AirfoilView($('flow2'), { animCanvas: $('anim2') });
  const flowApp = window.__app;                       // set by app.js: {store, view}
  const fmt = (v, d = 3) => (Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(2) : v.toFixed(d));

  // ---------------------------------------------------------------- sidebar
  const sel = $('afSel');
  const presets = Aero.Airfoils.list().concat([{ id: 'naca4-custom', label: 'NACA 4-digit (custom…)', note: '' }]);
  presets.forEach((p) => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.label; sel.appendChild(o); });
  sel.value = 'naca2412';

  const drawCp = () => UI.drawCpPlot($('cpPlot'), view.res, { exact: $('afExact').checked });
  function showResults() {
    const r = view.res;
    $('afNote').textContent = view.id === 'naca4-custom' ? customNote() : presets.find((p) => p.id === view.id).note;
    if (!r) { $('afOut').textContent = view.error || 'no solution'; $('afWarn').innerHTML = ''; drawCp(); return; }
    const st = r.stagnation;
    const pad = (k, v) => k.padEnd(20) + v;
    $('afOut').textContent = [
      pad('cl (panel method)', fmt(r.cl)),
      pad('cl (thin airfoil)', fmt(r.thinCl) + '  2π(α−αL0)'),
      ...(r.exactCl !== undefined ? [pad('cl (exact)', fmt(r.exactCl) + '  err ' + fmt(100 * (r.cl / r.exactCl - 1), 2) + '%')] : []),
      pad('cm,c/4 (panel)', fmt(r.cmC4)),
      pad('cm,c/4 (thin)', fmt(r.thinCm) + '  (π/4)(A2−A1)'),
      pad('cm,LE (panel)', fmt(r.cmLE)),
      pad('centre of pressure', r.xcp === null ? '– (no lift)' : 'x/c = ' + fmt(r.xcp, 3)),
      pad('Γ/(V∞c) = cl/2', fmt(r.Gamma / (r.V * r.chord))),
      pad('min Cp', fmt(r.minCp.value) + ' @ x/c ' + fmt(r.minCp.x, 3)),
      pad('stagnation point', st ? 'x/c ' + fmt(st.x, 3) + ', y/c ' + fmt(st.y, 3) : 'not found'),
      pad('method', (r.method === 'vortex' ? 'vortex panels' : 'Hess–Smith') + ', N = ' + r.N),
    ].join('\n');
    $('afWarn').innerHTML = r.warnings.map((w) => '<li>' + w.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</li>').join('');
    drawCp();
  }
  function update(id, alphaDeg, extra) { view.set(id, alphaDeg, extra); $('afExact').disabled = !(view.res && view.res.exactCp); showResults(); }

  sel.onchange = () => { $('afCustom').hidden = sel.value !== 'naca4-custom'; update(sel.value, undefined); };

  // generic NACA 4-digit: camber m (% chord), position of max camber p (% chord), thickness t (% chord)
  const cm = $('afM'), cp = $('afP'), ct = $('afT');
  function customNote() {
    const c = view.custom, d = (v) => Math.round(v), whole = [c.m * 100, c.p * 10, c.t * 100].every((v) => Math.abs(v - Math.round(v)) < 1e-9);
    return (whole ? `This is the standard NACA ${d(c.m * 100)}${d(c.p * 10)}${String(d(c.t * 100)).padStart(2, '0')}. ` : 'Non-standard (fractional) NACA 4-digit parameters. ') + 'Camber line and thickness distribution as in Abbott & von Doenhoff.';
  }
  const readCustom = () => ({ m: +cm.value / 100, p: +cp.value / 100, t: +ct.value / 100 });
  const customLabels = () => { $('afMtxt').textContent = (+cm.value).toFixed(1) + ' %'; $('afPtxt').textContent = Math.round(cp.value) + ' %'; $('afTtxt').textContent = (+ct.value).toFixed(1) + ' %'; cp.disabled = +cm.value === 0; };
  for (const el of [cm, cp, ct]) {
    el.oninput = () => { customLabels(); update('naca4-custom', undefined, { custom: readCustom() }); };
    el.addEventListener('wheel', (ev) => { ev.preventDefault(); const st = +el.step * (ev.deltaY < 0 ? 1 : -1); el.value = Math.max(+el.min, Math.min(+el.max, +el.value + st)); el.oninput(); }, { passive: false });
  }
  customLabels();
  // reference frame: airfoil fixed (flow rotates) or flow horizontal (airfoil rotates about its quarter chord)
  for (const rb of document.querySelectorAll('input[name=afFrame]')) rb.onchange = () => { if (rb.checked) update(undefined, undefined, { frame: rb.value }); };
  const num = $('afAlphaNum'), rng = $('afAlpha');
  const setAlpha = (v) => { if (!Number.isFinite(v)) return; v = Math.max(-20, Math.min(25, v)); num.value = +v.toFixed(3); rng.value = v; update(undefined, v); };
  num.oninput = () => setAlpha(parseFloat(num.value));
  rng.oninput = () => setAlpha(+rng.value);
  num.addEventListener('wheel', (ev) => { ev.preventDefault(); const st = 0.5 * (ev.shiftKey ? 0.1 : 1); setAlpha((parseFloat(num.value) || 0) + (ev.deltaY < 0 ? st : -st)); }, { passive: false });

  // animation + display controls (same behaviour as the other tab)
  const anim = view.anim, bind = (id, key) => { $(id).onchange = () => { view.opt[key] = $(id).checked; view.scheduleCompute(0); }; };
  const setPlay = (on) => { anim.setPlaying(on); $('afPlay').textContent = on ? '⏸ Pause' : '▶ Play'; view.draw(); };
  $('afPlay').onclick = () => setPlay(!anim.opt.playing);
  $('afSpeed').oninput = () => { anim.opt.speed = Math.pow(10, +$('afSpeed').value); $('afSpeedTxt').textContent = '×' + anim.opt.speed.toFixed(anim.opt.speed < 1 ? 2 : 1); };
  $('afDensity').oninput = () => { anim.opt.density = +$('afDensity').value; anim.setCount(); };
  $('afColor').onchange = () => { anim.opt.colorBySpeed = $('afColor').checked; };
  bind('afLines', 'showLines'); bind('afSurf', 'cpSurface'); bind('afHeat', 'heat');
  $('afExact').onchange = drawCp; bind('afStag', 'showStag'); bind('afArrows', 'arrows');
  $('afSpacing').oninput = () => { view.opt.spacingPx = +$('afSpacing').value; view.scheduleCompute(80); };
  $('afReset').onclick = () => view.vp.reset();
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) setPlay(false);

  view.onReadout = (r) => {
    $('afHover').textContent = !r ? 'Move the mouse over the flow.' : r.inside ? `x = ${fmt(r.x)}, y = ${fmt(r.y)}\n(inside the airfoil)` :
      `x = ${fmt(r.x)}, y = ${fmt(r.y)}\nu = ${fmt(r.u)}, v = ${fmt(r.v)}\n|V| = ${fmt(r.V)}\nCp = ${fmt(r.Cp)}`;
  };
  const oldCompute = view.compute.bind(view);
  view.compute = () => { oldCompute(); $('afStats').textContent = `${view.cache.lines.length} streamlines, ${view.cache.ms.toFixed(0)} ms`; };

  // ---------------------------------------------------------------- tab switching
  let started = false;
  function resizeAir() {
    view.resize();
    if (!started) { started = true; const s = Math.max(60, Math.min(600, view.vp.W / 1.9)); view.vp.cx = view.vp.home.cx = 0.5; view.vp.cy = view.vp.home.cy = 0; view.vp.scale = view.vp.home.scale = s; }
    view.scheduleCompute(0); drawCp();
  }
  function showTab(air) {
    $('tabFlow').hidden = air; $('tabAir').hidden = !air;
    $('tabBtnFlow').classList.toggle('on', !air); $('tabBtnAir').classList.toggle('on', air);
    const on = air ? view.anim : flowApp.view.anim, off = air ? flowApp.view.anim : view.anim;
    off.stop();
    if (air) { resizeAir(); } else { flowApp.view.resize(); flowApp.view.scheduleCompute(0); }
    on.start();
  }
  $('tabBtnFlow').onclick = () => showTab(false);
  $('tabBtnAir').onclick = () => showTab(true);
  window.addEventListener('resize', () => { if (!$('tabAir').hidden) resizeAir(); });

  // ---------------------------------------------------------------- save / load (both tabs share one pair of buttons per tab)
  const AIR_BOXES = { showLines: 'afLines', showStag: 'afStag', arrows: 'afArrows', cpSurface: 'afSurf', heat: 'afHeat' };
  function applyAirfoil(d) {
    for (const [k, id] of Object.entries(AIR_BOXES)) if (k in d.options) { view.opt[k] = d.options[k]; $(id).checked = d.options[k]; }
    if ('spacingPx' in d.options) { view.opt.spacingPx = d.options.spacingPx; $('afSpacing').value = d.options.spacingPx; }
    if (d.view) { view.vp.cx = d.view.cx; view.vp.cy = d.view.cy; view.vp.scale = d.view.scale; }
    sel.value = d.airfoil; $('afCustom').hidden = d.airfoil !== 'naca4-custom';
    cm.value = d.custom.m * 100; cp.value = d.custom.p * 100; ct.value = d.custom.t * 100; customLabels();
    num.value = d.alphaDeg; rng.value = d.alphaDeg; document.querySelector(`input[name=afFrame][value=${d.frame}]`).checked = true;
    update(d.airfoil, d.alphaDeg, { custom: d.custom, frame: d.frame });
  }
  function message(text, bad) { for (const id of ['ioMsgFlow', 'ioMsgAir']) { const el = $(id); el.textContent = text; el.style.color = bad ? '#b00' : '#2a7a2a'; } }
  async function loadFile(file) {
    if (!file) return;
    try {
      const res = UI.IO.parse(await UI.IO.readFile(file));
      if (!res.ok) { message('Not loaded: ' + res.error, true); return; }
      if (res.data.tab === 'flow') { showTab(false); flowApp.applyFlow(res.data); } else { showTab(true); applyAirfoil(res.data); }
      message('Loaded ' + file.name + ' (' + (res.data.tab === 'flow' ? 'Build a flow' : 'Airfoils') + ' tab).', false);
    } catch (e) { message('Not loaded: ' + e.message, true); }
  }
  const stamp = () => new Date().toISOString().slice(0, 10);
  $('saveFlow').onclick = () => { UI.IO.download('flow-' + stamp() + '.json', UI.IO.flowToJSON(flowApp.store.items, flowApp.view)); message('Saved the flow as a .json file in your downloads.', false); };
  $('saveAir').onclick = () => { UI.IO.download('airfoil-' + stamp() + '.json', UI.IO.airfoilToJSON(view)); message('Saved the airfoil setup as a .json file in your downloads.', false); };
  for (const [btn, inp] of [['loadFlow', 'fileFlow'], ['loadAir', 'fileAir']]) {
    $(btn).onclick = () => $(inp).click();
    $(inp).onchange = () => { loadFile($(inp).files[0]); $(inp).value = ''; };
  }

  view.set('naca2412', 4); $('afExact').disabled = true; showResults();
  window.__air = view;                                 // handy for the console
})();
