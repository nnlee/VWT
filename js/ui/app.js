/* ============================================================================
 * app.js -- wires the page together: sidebar, docked element editor, options.
 * ========================================================================== */
(function () {
  'use strict';
  const Aero = window.Aero, UI = Aero.UI, $ = (id) => document.getElementById(id);
  const store = new UI.Store(), view = new UI.FlowView($('flow'), store, { animCanvas: $('anim') });

  // ---------------------------------------------------------------- sidebar: element list
  function renderList() {
    const ul = $('elements'); ul.innerHTML = '';
    if (!store.items.length) ul.innerHTML = '<li class="empty">No elements yet. Add one below or load an example.</li>';
    for (const e of store.items) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot ${e.type === 'source' && e.strength < 0 ? 'sink' : e.type}"></span><span class="txt"><b>${UI.SPEC[e.type].label}</b><br>${UI.describe(e)}</span>`;
      const ed = document.createElement('button'); ed.textContent = 'Edit'; ed.onclick = () => openEditor(e.id);
      const rm = document.createElement('button'); rm.textContent = '✕'; rm.title = 'Remove'; rm.onclick = () => store.remove(e.id);
      li.append(ed, rm); ul.appendChild(li);
    }
  }
  store.onChange(() => renderList());

  // ---------------------------------------------------------------- add / presets
  for (const t of ['uniform', 'source', 'vortex', 'doublet']) {
    const b = document.createElement('button'); b.textContent = '+ ' + UI.SPEC[t].label; b.onclick = () => { const e = store.add(t); openEditor(e.id); };
    $('addButtons').appendChild(b);
  }
  const sel = $('preset');
  UI.PRESETS.forEach((p) => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.label; sel.appendChild(o); });
  sel.onchange = () => { for (const id of [...cards.keys()]) closeCard(id); const p = UI.PRESETS.find((q) => q.id === sel.value); store.set(p.make()); $('presetNote').textContent = p.note; view.vp.reset(); };

  // ---------------------------------------------------------------- editor panel (docked, non-modal)
  // One small card per open element, stacked in the top-right corner of the canvas. Cards stay open while you
  // drag, zoom or open other cards, so e.g. a vortex and a doublet can be tuned side by side. Every edit is live.
  const cards = new Map();                               // id -> {el, fields:[{f, num, rng}], snapshot}
  const panel = $('panel');
  const rangeFor = (f, v) => {                           // slider range for a field, widened if the value is outside it
    if (f.deg) return { min: -180, max: 180, step: 1 };
    if (f.key === 'x0' || f.key === 'y0') { const m = Math.max(4, Math.ceil(Math.abs(v) + 1)); return { min: -m, max: m, step: 0.05 }; }
    const m = Math.max(10, Math.ceil(Math.abs(v) * 1.5)); return { min: -m, max: m, step: 0.1 };
  };
  const shown = (f, e) => +(f.deg ? (e[f.key] * 180) / Math.PI : e[f.key]).toFixed(6);
  function refreshCard(id) {
    const c = cards.get(id), e = store.get(id); if (!c || !e) return;
    c.title.textContent = UI.describe(e);
    for (const { f, num, rng } of c.fields) {
      const v = shown(f, e), r = rangeFor(f, v);
      if (document.activeElement !== num) num.value = v;
      rng.min = r.min; rng.max = r.max; rng.step = r.step; rng.value = v;
    }
  }
  function openEditor(id) {
    if (cards.has(id)) { const c = cards.get(id); c.el.scrollIntoView({ block: 'nearest' }); c.el.classList.add('flash'); setTimeout(() => c.el.classList.remove('flash'), 400); return; }
    const e = store.get(id), spec = UI.SPEC[e.type], el = document.createElement('div'); el.className = 'card';
    const head = document.createElement('div'); head.className = 'cardHead';
    head.innerHTML = `<span class="dot ${e.type === 'source' && e.strength < 0 ? 'sink' : e.type}"></span><b>${spec.label}</b>`;
    const help = document.createElement('span'); help.className = 'helpIcon'; help.textContent = '?'; help.title = spec.help; head.appendChild(help);
    const fold = document.createElement('button'); fold.textContent = '–'; fold.title = 'Collapse / expand'; fold.onclick = () => el.classList.toggle('folded');
    head.appendChild(fold);
    const close = document.createElement('button'); close.textContent = '✕'; close.title = 'Close this panel (the element stays)'; close.onclick = () => closeCard(id);
    head.appendChild(close); el.appendChild(head);
    const title = document.createElement('div'); title.className = 'cardTitle'; el.appendChild(title);   // one-line summary, stays visible when folded
    const fields = [];
    const body = document.createElement('div'); body.className = 'cardBody'; el.appendChild(body);
    const posBox = document.createElement('div'); posBox.className = 'posBox'; posBox.hidden = true;
    const hasPos = spec.fields.some((f) => f.key === 'x0');
    if (hasPos) {
      const tg = document.createElement('a'); tg.href = '#'; tg.className = 'posToggle'; tg.textContent = 'Position ▸';
      tg.onclick = (ev) => { ev.preventDefault(); posBox.hidden = !posBox.hidden; tg.textContent = posBox.hidden ? 'Position ▸' : 'Position ▾'; };
      body.append(posBox); body.insertBefore(tg, posBox);
    }
    for (const f of spec.fields) {
      const row = document.createElement('div'); row.className = 'frow';
      const lab = document.createElement('label'); lab.textContent = f.label + (f.unit ? ' (' + f.unit + ')' : '');
      const num = document.createElement('input'); num.type = 'number'; num.step = f.step || 'any';
      const rng = document.createElement('input'); rng.type = 'range';
      const apply = (v) => { if (Number.isFinite(v)) store.update(id, { [f.key]: f.deg ? (v * Math.PI) / 180 : v }); };
      num.oninput = () => apply(parseFloat(num.value));
      rng.oninput = () => { num.value = +(+rng.value).toFixed(6); apply(+rng.value); };
      // scroll wheel over a number steps it (Shift = 10x finer): the quickest way to sweep a strength
      num.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const st = (f.step || 0.1) * (ev.shiftKey ? 0.1 : 1), v = parseFloat(num.value) || 0, nv = +(v + (ev.deltaY < 0 ? st : -st)).toFixed(6);
        num.value = nv; apply(nv);
      }, { passive: false });
      row.append(lab, num, rng); (f.key === 'x0' || f.key === 'y0' ? posBox : body).appendChild(row); fields.push({ f, num, rng });
    }
    const btns = document.createElement('div'); btns.className = 'cardBtns';
    const reset = document.createElement('button'); reset.textContent = 'Reset'; reset.title = 'Back to the values when this panel was opened';
    reset.onclick = () => { if (store.get(id)) store.update(id, cards.get(id).snapshot); };
    const del = document.createElement('button'); del.textContent = 'Delete'; del.title = 'Delete this element from the flow'; del.onclick = () => store.remove(id);
    btns.append(reset, del); body.appendChild(btns);
    panel.appendChild(el); cards.set(id, { el, fields, title, snapshot: Object.assign({}, e) });
    panel.hidden = false; refreshCard(id);
  }
  function closeCard(id) { const c = cards.get(id); if (c) { c.el.remove(); cards.delete(id); } panel.hidden = !cards.size; }
  store.onChange((kind) => {
    for (const id of [...cards.keys()]) { if (!store.get(id)) closeCard(id); else refreshCard(id); }
    if (kind === 'structure' && !store.items.length) panel.hidden = true;
  });
  view.onEdit = openEditor;

  // ---------------------------------------------------------------- options + readout
  const bind = (id, key, conv = (c) => c.checked) => { $(id).onchange = () => { view.opt[key] = conv($(id)); view.scheduleCompute(0); }; };
  bind('optHide', 'hideInterior'); bind('optStag', 'showStag'); bind('optArrows', 'arrows');
  $('optSpacing').oninput = () => { view.opt.spacingPx = +$('optSpacing').value; view.scheduleCompute(80); };
  // animation controls
  const anim = view.anim, reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const setPlay = (on) => { anim.setPlaying(on); $('playBtn').textContent = on ? '⏸ Pause' : '▶ Play'; view.draw(); };
  $('playBtn').onclick = () => setPlay(!anim.opt.playing);
  $('animSpeed').oninput = () => { anim.opt.speed = Math.pow(10, +$('animSpeed').value); $('animSpeedTxt').textContent = '×' + anim.opt.speed.toFixed(anim.opt.speed < 1 ? 2 : 1); };
  $('animDensity').oninput = () => { anim.opt.density = +$('animDensity').value; anim.setCount(); };
  $('optColor').onchange = () => { anim.opt.colorBySpeed = $('optColor').checked; };
  bind('optLines', 'showLines');
  if (reduce) setPlay(false);
  $('resetView').onclick = () => view.vp.reset();
  const fmt = (v) => (Math.abs(v) >= 1e4 || (v !== 0 && Math.abs(v) < 1e-3) ? v.toExponential(2) : v.toFixed(3));
  view.onReadout = (r) => {
    $('readout').textContent = !r ? 'Move the mouse over the flow.' :
      `x = ${fmt(r.x)}, y = ${fmt(r.y)}` + (r.V === undefined ? '' : `\nu = ${fmt(r.u)}, v = ${fmt(r.v)}\n|V| = ${fmt(r.V)}` + (r.Cp === null ? '' : `\nCp = ${fmt(r.Cp)}`));
  };
  // stats line after each compute
  const oldCompute = view.compute.bind(view);
  view.compute = () => { oldCompute(); const c = view.cache; $('stats').textContent = `${c.lines.length} streamlines, ${c.bodies.length} body, ${c.stag.length} stagnation point(s), ${c.ms.toFixed(0)} ms`; };

  // ---------------------------------------------------------------- start
  let first = true;
  function resize() {
    view.resize();
    if (first) { first = false; const s = Math.max(40, Math.min(160, Math.min(view.vp.W / 6.2, view.vp.H / 5))); view.vp.scale = view.vp.home.scale = s; }   // fit the typical +-2.5 unit scene
    view.scheduleCompute(0);
  }
  window.addEventListener('resize', resize);
  sel.value = 'cylinder'; sel.onchange();
  resize();
  anim.start();
  // load a validated flow file (see saveload.js): replaces the elements, view and display options
  const FLOW_BOXES = { hideInterior: 'optHide', showStag: 'optStag', arrows: 'optArrows', showLines: 'optLines' };
  function applyFlow(d) {
    for (const id of [...cards.keys()]) closeCard(id);
    for (const [k, id] of Object.entries(FLOW_BOXES)) if (k in d.options) { view.opt[k] = d.options[k]; $(id).checked = d.options[k]; }
    if ('spacingPx' in d.options) { view.opt.spacingPx = d.options.spacingPx; $('optSpacing').value = d.options.spacingPx; }
    if (d.view) { view.vp.cx = d.view.cx; view.vp.cy = d.view.cy; view.vp.scale = d.view.scale; }
    store.set(d.elements); $('presetNote').textContent = 'Loaded from a file.'; view.draw(); view.scheduleCompute(0);
  }
  window.__app = { store, view, applyFlow };          // handy for the console while exploring
})();
