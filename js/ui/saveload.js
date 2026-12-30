/* ============================================================================
 * saveload.js -- save / load the state of either tab as a small JSON file
 * ----------------------------------------------------------------------------
 * File format (plain text, safe to edit by hand):
 *   { "format": "aero-lab", "version": 1, "tab": "flow" | "airfoil", ... }
 *
 *   tab "flow":    elements [{type, ...fields}], view {cx, cy, scale}, options {...}
 *   tab "airfoil": airfoil (preset id or "naca4-custom"), alphaDeg, custom {m, p, t},
 *                  frame ("body" | "wind"), view {...}, options {...}
 *
 * SECURITY / ROBUSTNESS: a file is untrusted input. parse() NEVER evaluates anything and
 * copies only known fields, after checking type and range. Everything else in the file is
 * ignored. The result is a clean object, or an error message a student can read.
 * No DOM is needed for parse()/toJSON(); only download()/readFile() touch the browser.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, UI = Aero.UI;
  const FORMAT = 'aero-lab', VERSION = 1, MAX_ELEMENTS = 100;

  const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
  const bool = (v) => typeof v === 'boolean';

  /** Keep only the listed boolean/number options that are present and valid. */
  function cleanOptions(o, spec) {
    const out = {};
    if (!o || typeof o !== 'object') return out;
    for (const [k, kind] of Object.entries(spec)) {
      if (!(k in o)) continue;
      if (kind === 'bool' && bool(o[k])) out[k] = o[k];
      if (kind === 'spacing' && num(o[k], 9, 40)) out[k] = o[k];
    }
    return out;
  }
  function cleanView(v) {
    if (!v || typeof v !== 'object') return null;
    return num(v.cx, -1e4, 1e4) && num(v.cy, -1e4, 1e4) && num(v.scale, 8, 4000) ? { cx: v.cx, cy: v.cy, scale: v.scale } : null;
  }

  const FLOW_OPTS = { hideInterior: 'bool', showStag: 'bool', arrows: 'bool', showLines: 'bool', spacingPx: 'spacing' };
  const AIR_OPTS = { showLines: 'bool', showStag: 'bool', arrows: 'bool', cpSurface: 'bool', heat: 'bool', spacingPx: 'spacing' };

  // ---------------------------------------------------------------- state -> object
  function flowToJSON(items, view) {
    return {
      format: FORMAT, version: VERSION, tab: 'flow',
      elements: items.map((e) => { const o = { type: e.type }; for (const f of UI.SPEC[e.type].fields) o[f.key] = e[f.key]; return o; }),
      view: { cx: view.vp.cx, cy: view.vp.cy, scale: view.vp.scale },
      options: Object.fromEntries(Object.keys(FLOW_OPTS).map((k) => [k, view.opt[k]])),
    };
  }
  function airfoilToJSON(av) {
    return {
      format: FORMAT, version: VERSION, tab: 'airfoil',
      airfoil: av.id, alphaDeg: av.alphaDeg, custom: { m: av.custom.m, p: av.custom.p, t: av.custom.t }, frame: av.frame,
      view: { cx: av.vp.cx, cy: av.vp.cy, scale: av.vp.scale },
      options: Object.fromEntries(Object.keys(AIR_OPTS).map((k) => [k, av.opt[k]])),
    };
  }

  // ---------------------------------------------------------------- text -> validated object
  /** @returns {{ok:true, data}|{ok:false, error}} */
  function parse(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { return { ok: false, error: 'This file is not valid JSON (' + e.message + ').' }; }
    if (!d || typeof d !== 'object' || d.format !== FORMAT) return { ok: false, error: 'This is not an Aerodynamics Lab file (missing "format": "' + FORMAT + '").' };
    if (d.version !== VERSION) return { ok: false, error: 'Unsupported file version ' + d.version + ' (this app reads version ' + VERSION + ').' };
    const view = cleanView(d.view);
    if (d.tab === 'flow') {
      if (!Array.isArray(d.elements)) return { ok: false, error: 'The file has no "elements" list.' };
      if (d.elements.length > MAX_ELEMENTS) return { ok: false, error: 'Too many elements (limit ' + MAX_ELEMENTS + ').' };
      const elements = [];
      for (let i = 0; i < d.elements.length; i++) {
        const e = d.elements[i], spec = e && typeof e.type === 'string' && Object.prototype.hasOwnProperty.call(UI.SPEC, e.type) ? UI.SPEC[e.type] : null;
        if (!spec) return { ok: false, error: 'Element ' + (i + 1) + ' has an unknown type.' };
        const o = { type: e.type };
        for (const f of spec.fields) {
          if (!num(e[f.key], -1e6, 1e6)) return { ok: false, error: 'Element ' + (i + 1) + ' (' + e.type + '): "' + f.key + '" must be a finite number.' };
          o[f.key] = e[f.key];
        }
        elements.push(o);
      }
      return { ok: true, data: { tab: 'flow', elements, view, options: cleanOptions(d.options, FLOW_OPTS) } };
    }
    if (d.tab === 'airfoil') {
      const ids = Aero.Airfoils.list().map((p) => p.id).concat(['naca4-custom']);
      if (typeof d.airfoil !== 'string' || !ids.includes(d.airfoil)) return { ok: false, error: 'Unknown airfoil "' + String(d.airfoil).slice(0, 40) + '".' };
      if (!num(d.alphaDeg, -20, 25)) return { ok: false, error: '"alphaDeg" must be a number between -20 and 25.' };
      const c = d.custom || { m: 0.02, p: 0.4, t: 0.12 };
      if (!num(c.m, 0, 0.095) || !num(c.p, 0.1, 0.9) || !num(c.t, 0.02, 0.3)) return { ok: false, error: 'The custom NACA parameters are out of range (m 0-0.095, p 0.1-0.9, t 0.02-0.3).' };
      const frame = d.frame === 'wind' ? 'wind' : 'body';
      return { ok: true, data: { tab: 'airfoil', airfoil: d.airfoil, alphaDeg: d.alphaDeg, custom: { m: c.m, p: c.p, t: c.t }, frame, view, options: cleanOptions(d.options, AIR_OPTS) } };
    }
    return { ok: false, error: 'The file\'s "tab" must be "flow" or "airfoil".' };
  }

  // ---------------------------------------------------------------- browser helpers
  /** Offer `obj` as a downloaded .json file (works from file:// too). */
  function download(filename, obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  /** Read a user-chosen File as text (rejects files over 1 MB: real files are a few kB). */
  function readFile(file) {
    return new Promise((resolve, reject) => {
      if (file.size > 1e6) { reject(new Error('The file is too large to be an Aerodynamics Lab file.')); return; }
      const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = () => reject(new Error('Could not read the file.')); fr.readAsText(file);
    });
  }

  UI.IO = { FORMAT, VERSION, flowToJSON, airfoilToJSON, parse, download, readFile };
})(typeof globalThis !== 'undefined' ? globalThis : window);
