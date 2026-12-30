/* ============================================================================
 * state.js -- the app's data: a list of flow elements + element metadata
 * ----------------------------------------------------------------------------
 * The "model" of the Build-a-flow tab is just an array of the plain element objects
 * of Stage 1 ({type:'source', strength, x0, y0}, ...), each with an extra `id`.
 * The physics functions ignore the extra field, so the array is passed straight to
 * Aero.Flow.velocity(...). This file contains NO physics and NO drawing.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, UI = (Aero.UI = Aero.UI || {});
  const deg = Aero.deg;

  /** What the editor shows for each element type. `deg:true` fields are stored in radians, shown in degrees. */
  const SPEC = {
    uniform: { label: 'Uniform flow', make: () => Aero.uniform({ V: 1, alpha: 0 }),
      fields: [{ key: 'V', label: 'Speed V∞', step: 0.1 }, { key: 'alpha', label: 'Angle α', unit: '°', deg: true, step: 1 }],
      help: 'Flow of speed V∞ at angle α above the +x axis.' },
    source: { label: 'Source / sink', make: () => Aero.source({ strength: 2, x0: 0, y0: 0 }),
      fields: [{ key: 'strength', label: 'Strength Λ', step: 0.5 }, { key: 'x0', label: 'x position', step: 0.1 }, { key: 'y0', label: 'y position', step: 0.1 }],
      help: 'Λ > 0: source (fluid flows out). Λ < 0: sink. Λ is the volume flow per unit depth.' },
    vortex: { label: 'Vortex', make: () => Aero.vortex({ gamma: 3, x0: 0, y0: 0 }),
      fields: [{ key: 'gamma', label: 'Circulation Γ', step: 0.5 }, { key: 'x0', label: 'x position', step: 0.1 }, { key: 'y0', label: 'y position', step: 0.1 }],
      help: 'Anderson sign convention: Γ > 0 is CLOCKWISE.' },
    doublet: { label: 'Doublet', make: () => Aero.doublet({ kappa: 2 * Math.PI, x0: 0, y0: 0 }),
      fields: [{ key: 'kappa', label: 'Strength κ', step: 0.5 }, { key: 'x0', label: 'x position', step: 0.1 }, { key: 'y0', label: 'y position', step: 0.1 }],
      help: 'κ > 0: a source and a sink pushed together, axis pointing in +x (from source to sink). Added to a uniform stream V∞ it gives flow over a cylinder of radius R = sqrt(κ / (2π V∞)).' },
  };

  /** One-line description for the sidebar. */
  function describe(e) {
    const f = (v) => (Math.round(v * 1000) / 1000).toString(), at = ` at (${f(e.x0)}, ${f(e.y0)})`;
    switch (e.type) {
      case 'uniform': return `V∞ = ${f(e.V)}, α = ${f((e.alpha * 180) / Math.PI)}°`;
      case 'source': return `${e.strength >= 0 ? 'Source' : 'Sink'} Λ = ${f(e.strength)}${at}`;
      case 'vortex': return `Γ = ${f(e.gamma)} (${e.gamma >= 0 ? 'clockwise' : 'counter-clockwise'})${at}`;
      case 'doublet': return `κ = ${f(e.kappa)}${at}`;
    }
    return e.type;
  }

  // ---- starting points for students ------------------------------------------------------------------------
  const PRESETS = [
    { id: 'empty', label: 'Empty', make: () => [], note: 'Start from nothing and add elements yourself.' },
    { id: 'uniform', label: 'Uniform stream', make: () => [Aero.uniform({ V: 1 })], note: 'Parallel streamlines.' },
    { id: 'cylinder', label: 'Cylinder (non-lifting)', make: () => Aero.Presets.cylinder({ V: 1, R: 1 }), note: 'Uniform flow + doublet. Stagnation points at (±1, 0); Cp = 1 − 4 sin²θ.' },
    { id: 'lifting', label: 'Lifting cylinder', make: () => Aero.Presets.rotatingCylinder({ V: 1, R: 1, Gamma: 2 * Math.PI }), note: 'Add a vortex: the stagnation points move down (Γ clockwise) and the cylinder carries lift ρVΓ per unit span.' },
    { id: 'rankine', label: 'Rankine oval', make: () => Aero.Presets.rankineOval({ V: 1, Lambda: 3, a: 1 }), note: 'Uniform flow + source + sink: a closed oval body.' },
    { id: 'halfbody', label: 'Half body', make: () => [Aero.uniform({ V: 1 }), Aero.source({ strength: 3, x0: 0, y0: 0 })], note: 'Uniform flow + source: the source fluid is swept downstream, giving an open-ended body.' },
    { id: 'dipole', label: 'Source + sink pair', make: () => [Aero.source({ strength: 3, x0: -1, y0: 0 }), Aero.source({ strength: -3, x0: 1, y0: 0 })], note: 'No stream: fluid flows from the source to the sink.' },
    { id: 'vortex', label: 'Free vortex', make: () => [Aero.vortex({ gamma: 4, x0: 0, y0: 0 })], note: 'Circular streamlines, speed Γ / (2π r).' },
  ];

  // ---- the store -------------------------------------------------------------------------------------------
  let nextId = 1;
  class Store {
    constructor() { this.items = []; this.listeners = []; }
    onChange(fn) { this.listeners.push(fn); }
    _fire(kind) { this.listeners.forEach((f) => f(kind)); }
    set(elements) { this.items = elements.map((e) => Object.assign({ id: nextId++ }, e)); this._fire('structure'); }
    add(type) {
      const e = Object.assign({ id: nextId++ }, SPEC[type].make());
      // a fresh singular element goes just off-centre so it does not sit exactly on an existing one
      if ('x0' in e) { const n = this.items.filter((q) => 'x0' in q).length; e.x0 = Math.round(0.8 * n * 10) / 10 * (n % 2 ? 1 : -1); }
      this.items.push(e); this._fire('structure'); return e;
    }
    get(id) { return this.items.find((e) => e.id === id); }
    update(id, props) { Object.assign(this.get(id), props); this._fire('value'); }
    remove(id) { this.items = this.items.filter((e) => e.id !== id); this._fire('structure'); }
  }

  UI.SPEC = SPEC; UI.PRESETS = PRESETS; UI.describe = describe; UI.Store = Store;
})(typeof globalThis !== 'undefined' ? globalThis : window);
