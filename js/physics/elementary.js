/* ============================================================================
 * elementary.js  --  PHYSICS MODULE, STAGE 1: elementary incompressible flows
 * ----------------------------------------------------------------------------
 * Reference: J.D. Anderson, "Fundamentals of Aerodynamics", Chapter 3
 *            (section titles given below; equation/section numbers differ a
 *            little between editions, so check against your copy).
 *
 * This file contains ONLY math. It knows nothing about canvases or the DOM.
 *
 * WHY A GLOBAL `Aero` OBJECT AND NOT ES6 `import`?
 *   Browsers block <script type="module"> when a page is opened via file://
 *   (CORS). Classic scripts that attach to one global namespace work on
 *   file://, on a static server and on GitHub Pages, so we use those.
 *
 * SIGN CONVENTIONS (identical to Anderson):
 *   - Cartesian velocity from the stream function:
 *         u =  d(psi)/dy          v = -d(psi)/dx
 *   - Polar velocity from the stream function:
 *         Vr = (1/r) d(psi)/d(theta)      Vtheta = -d(psi)/dr
 *   - Source strength  Lambda > 0 : source (flow out).  Lambda < 0 : sink.
 *   - Vortex strength  Gamma  > 0 : CLOCKWISE rotation  (Anderson's choice!)
 *         so that  Gamma = - (closed line integral of V . ds), counter-clockwise path.
 *   - Doublet strength kappa > 0 : the orientation that, added to a uniform
 *         flow in +x, gives flow over a cylinder (Anderson Sec. 3.x "Doublet").
 *   - Angles are in RADIANS inside the physics code. Use Aero.deg() to convert.
 *
 * DATA MODEL
 *   An "element" is a plain object  { type:'source', strength:2, x0:0, y0:0 }.
 *   A "flow" is just an array of elements. Because elements are plain data,
 *   the Stage-4 UI can edit them freely and they are easy to serialize.
 * ========================================================================== */
(function (root) {
  'use strict';

  const Aero = (root.Aero = root.Aero || {});
  const TWO_PI = 2 * Math.PI;

  // Closer than this to a singularity (source, vortex or doublet centre) we
  // return NaN instead of a huge or infinite number. See "numerical notes".
  const R_MIN = 1e-9;

  /** degrees -> radians */
  Aero.deg = (d) => (d * Math.PI) / 180;

  // ---------------------------------------------------------------------------
  // Element constructors (just fill in defaults)
  // ---------------------------------------------------------------------------

  /** Uniform flow of speed V at angle alpha (rad) above the +x axis. */
  Aero.uniform = ({ V = 1, alpha = 0 } = {}) => ({ type: 'uniform', V, alpha });

  /** Source (strength>0) or sink (strength<0) at (x0,y0). strength = Lambda. */
  Aero.source = ({ strength = 1, x0 = 0, y0 = 0 } = {}) => ({ type: 'source', strength, x0, y0 });

  /** Free vortex at (x0,y0). gamma = Gamma, positive = clockwise. */
  Aero.vortex = ({ gamma = 1, x0 = 0, y0 = 0 } = {}) => ({ type: 'vortex', gamma, x0, y0 });

  /** Doublet at (x0,y0). kappa = doublet strength. */
  Aero.doublet = ({ kappa = 1, x0 = 0, y0 = 0 } = {}) => ({ type: 'doublet', kappa, x0, y0 });

  // ---------------------------------------------------------------------------
  // The four elementary flows.
  // Each has psi(p,x,y) -> number and velocity(p,x,y) -> {u,v}
  // where p is the element's parameter object.
  // ---------------------------------------------------------------------------
  const Elementary = {

    // ---- Uniform flow  (Anderson: "Uniform flow") --------------------------
    //   psi = V ( y cos(a) - x sin(a) )      u = V cos(a),  v = V sin(a)
    // For a = 0 this is the familiar psi = V*y.
    uniform: {
      psi(p, x, y) {
        return p.V * (y * Math.cos(p.alpha) - x * Math.sin(p.alpha));
      },
      velocity(p, x, y) {
        return { u: p.V * Math.cos(p.alpha), v: p.V * Math.sin(p.alpha) };
      },
    },

    // ---- Source / sink  (Anderson: "Source flow and sink flow") ------------
    //   psi = (Lambda / 2pi) * theta        Vr = Lambda / (2 pi r),  Vtheta = 0
    // Cartesian:  u = Lambda/(2pi) * dx / r^2,   v = Lambda/(2pi) * dy / r^2
    // NOTE: psi is multi-valued (theta jumps by 2pi). atan2 puts the jump
    // (the "branch cut") along the ray y = 0, x < x0. Velocity is unaffected.
    source: {
      psi(p, x, y) {
        const dx = x - p.x0, dy = y - p.y0;
        if (dx * dx + dy * dy < R_MIN * R_MIN) return NaN;
        return (p.strength / TWO_PI) * Math.atan2(dy, dx);
      },
      velocity(p, x, y) {
        const dx = x - p.x0, dy = y - p.y0, r2 = dx * dx + dy * dy;
        if (r2 < R_MIN * R_MIN) return { u: NaN, v: NaN };
        const k = p.strength / (TWO_PI * r2);
        return { u: k * dx, v: k * dy };
      },
    },

    // ---- Free vortex  (Anderson: "Vortex flow") ----------------------------
    //   psi = (Gamma / 2pi) * ln r          Vr = 0,  Vtheta = -Gamma / (2 pi r)
    // Cartesian:  u =  Gamma/(2pi) * dy / r^2,   v = -Gamma/(2pi) * dx / r^2
    // Irrotational everywhere EXCEPT the centre, where vorticity is infinite.
    vortex: {
      psi(p, x, y) {
        const dx = x - p.x0, dy = y - p.y0, r2 = dx * dx + dy * dy;
        if (r2 < R_MIN * R_MIN) return NaN;
        return (p.gamma / TWO_PI) * 0.5 * Math.log(r2); // ln r = 0.5 ln r^2
      },
      velocity(p, x, y) {
        const dx = x - p.x0, dy = y - p.y0, r2 = dx * dx + dy * dy;
        if (r2 < R_MIN * R_MIN) return { u: NaN, v: NaN };
        const k = p.gamma / (TWO_PI * r2);
        return { u: k * dy, v: -k * dx };
      },
    },

    // ---- Doublet  (Anderson: "Doublet flow") -------------------------------
    //   psi = -(kappa / 2pi) * sin(theta) / r = -(kappa / 2pi) * dy / r^2
    //   Vr = -(kappa/2pi) cos(theta)/r^2     Vtheta = -(kappa/2pi) sin(theta)/r^2
    // Cartesian:  u = (kappa/2pi) (dy^2 - dx^2)/r^4,   v = -(kappa/pi) dx dy / r^4
    doublet: {
      psi(p, x, y) {
        const dx = x - p.x0, dy = y - p.y0, r2 = dx * dx + dy * dy;
        if (r2 < R_MIN * R_MIN) return NaN;
        return (-p.kappa / TWO_PI) * dy / r2;
      },
      velocity(p, x, y) {
        const dx = x - p.x0, dy = y - p.y0, r2 = dx * dx + dy * dy;
        if (r2 < R_MIN * R_MIN) return { u: NaN, v: NaN };
        const r4 = r2 * r2;
        return {
          u: (p.kappa / TWO_PI) * (dy * dy - dx * dx) / r4,
          v: (-p.kappa / Math.PI) * dx * dy / r4,
        };
      },
    },
  };

  // ---------------------------------------------------------------------------
  // Superposition.  Laplace's equation is linear, so psi and (u,v) just ADD.
  // (Anderson: "Governing equation for irrotational, incompressible flow".)
  // ---------------------------------------------------------------------------
  function lookup(el) {
    const e = Elementary[el.type];
    if (!e) throw new Error('Unknown flow element type: ' + el.type);
    return e;
  }

  /** Stream function of a whole flow (array of elements) at (x,y). */
  function psi(elements, x, y) {
    let s = 0;
    for (const el of elements) s += lookup(el).psi(el, x, y);
    return s;
  }

  /** Velocity {u,v} of a whole flow at (x,y). */
  function velocity(elements, x, y) {
    let u = 0, v = 0;
    for (const el of elements) {
      const w = lookup(el).velocity(el, x, y);
      u += w.u; v += w.v;
    }
    return { u, v };
  }

  /** Speed |V| at (x,y). */
  function speed(elements, x, y) {
    const w = velocity(elements, x, y);
    return Math.hypot(w.u, w.v);
  }

  /** Freestream speed = magnitude of the sum of all uniform-flow vectors. */
  function freestreamSpeed(elements) {
    let u = 0, v = 0;
    for (const el of elements) {
      if (el.type === 'uniform') { u += el.V * Math.cos(el.alpha); v += el.V * Math.sin(el.alpha); }
    }
    return Math.hypot(u, v);
  }

  /**
   * Pressure coefficient from Bernoulli (incompressible):
   *     Cp = (p - p_inf) / q_inf = 1 - (V / V_inf)^2        (Anderson Eq. 3.38)
   * Vinf defaults to the net uniform-flow speed. If the flow has no uniform
   * component you MUST pass Vinf explicitly (Cp is meaningless otherwise).
   */
  function cp(elements, x, y, Vinf) {
    const Vref = Vinf !== undefined ? Vinf : freestreamSpeed(elements);
    if (!(Vref > 0)) throw new Error('Cp needs a reference speed: add a uniform flow or pass Vinf.');
    const w = velocity(elements, x, y);
    return 1 - (w.u * w.u + w.v * w.v) / (Vref * Vref);
  }

  Aero.Elementary = Elementary;
  Aero.Flow = { psi, velocity, speed, freestreamSpeed, cp };

  // ---------------------------------------------------------------------------
  // Preset used by tests (and later by Stage 2)
  // ---------------------------------------------------------------------------
  Aero.Presets = {
    /**
     * Non-lifting flow over a circular cylinder of radius R centred at the
     * origin: uniform flow V (+x) + doublet of strength kappa = 2 pi V R^2.
     * (Anderson: "Nonlifting flow over a circular cylinder".)
     */
    cylinder({ V = 1, R = 1 } = {}) {
      return [Aero.uniform({ V }), Aero.doublet({ kappa: TWO_PI * V * R * R })];
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
