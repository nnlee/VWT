/* ============================================================================
 * classic.js  --  PHYSICS MODULE, STAGE 2: classic combinations of elementary flows
 * ----------------------------------------------------------------------------
 * Needs elementary.js loaded first (uses Aero.uniform / source / vortex / doublet).
 *
 * Two kinds of thing live here, deliberately kept apart:
 *   (1) PRESETS   -- arrays of elements built with the Stage 1 machinery.
 *   (2) ANALYTIC  -- Anderson's closed-form results (stagnation points, body
 *                    size, surface Cp, lift). The solver never uses these; the
 *                    unit tests compare the superposition solution against them.
 *
 * Conventions are those of Stage 1 (see CHECKPOINT.md). Reminder: Gamma > 0 is
 * CLOCKWISE, which gives POSITIVE lift when the freestream is along +x.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero;
  const TWO_PI = 2 * Math.PI;

  // ---------------------------------------------------------------------------
  // (1) PRESETS
  // ---------------------------------------------------------------------------

  /**
   * Rankine oval: uniform flow V (+x) + source (+Lambda) at (-a,0) + sink
   * (-Lambda) at (+a,0).  The dividing streamline psi = 0 is a closed oval.
   *   psi = V y + (Lambda/2pi)(theta1 - theta2)     (theta1, theta2 measured
   *   from the source and from the sink).
   * Anderson: "Nonlifting flow over a Rankine oval" (Ch. 3, combination of a
   * uniform flow with a source and sink).
   */
  function rankineOval({ V = 1, Lambda = 1, a = 1 } = {}) {
    return [
      Aero.uniform({ V }),
      Aero.source({ strength: Lambda, x0: -a, y0: 0 }),
      Aero.source({ strength: -Lambda, x0: a, y0: 0 }),
    ];
  }

  /**
   * Lifting flow over a circular cylinder of radius R: uniform V (+x) +
   * doublet kappa = 2 pi V R^2 + vortex Gamma (clockwise if > 0), all at origin.
   * Anderson: "Lifting flow over a cylinder".
   * NOTE: our vortex psi is (Gamma/2pi) ln r, Anderson's is (Gamma/2pi) ln(r/R);
   * they differ by the constant (Gamma/2pi) ln R. The body streamline therefore
   * has psi = (Gamma/2pi) ln R here (0 in Anderson). Nothing physical changes.
   */
  function rotatingCylinder({ V = 1, R = 1, Gamma = 0 } = {}) {
    return [
      Aero.uniform({ V }),
      Aero.doublet({ kappa: TWO_PI * V * R * R }),
      Aero.vortex({ gamma: Gamma }),
    ];
  }

  // ---------------------------------------------------------------------------
  // (2) ANALYTIC RESULTS (the "answer key")
  // ---------------------------------------------------------------------------

  /**
   * Rankine oval geometry.
   *  - Stagnation points on the x-axis at x = +-xs, where on the axis outside
   *    the body  u = V - Lambda a / (pi (x^2 - a^2)) = 0:
   *        xs = a sqrt(1 + Lambda / (pi V a))                (Anderson)
   *  - Half-thickness h (body crosses the y-axis at y = +-h). From psi(0,h)=0:
   *        h = (Lambda / (pi V)) atan(a / h)
   *    which is transcendental in h; we solve it by bisection. The function
   *    f(h) = h - (Lambda/(pi V)) atan(a/h) is strictly increasing with
   *    f(0+) < 0 and f(Lambda/(2V)) > 0 (because atan < pi/2), so bisection
   *    on [0, Lambda/(2V)] is guaranteed to converge.
   *  - Speed at the top (0,h):  u = V + Lambda a / (pi (a^2 + h^2)), v = 0.
   */
  function rankineAnalytic({ V = 1, Lambda = 1, a = 1 } = {}) {
    const xs = a * Math.sqrt(1 + Lambda / (Math.PI * V * a));
    let lo = 0, hi = Lambda / (2 * V);
    for (let i = 0; i < 200; i++) {
      const h = 0.5 * (lo + hi);
      if (h - (Lambda / (Math.PI * V)) * Math.atan(a / h) < 0) lo = h; else hi = h;
    }
    const h = 0.5 * (lo + hi);
    const uTop = V + (Lambda * a) / (Math.PI * (a * a + h * h));
    return { xs, h, uTop, CpTop: 1 - (uTop / V) * (uTop / V) };
  }

  /**
   * Rotating cylinder results (Anderson, "Lifting flow over a cylinder" and
   * "The Kutta-Joukowski theorem and the generation of lift").
   *   Vtheta(R,theta) = -2 V sin(theta) - Gamma/(2 pi R)
   *   Cp(theta)       = 1 - (2 sin(theta) + Gamma/(2 pi R V))^2
   *   stagnation:  sin(theta_s) = -g,  g = Gamma/(4 pi V R)
   *        g < 1 : two points on the surface at theta = asin(-g) and pi - asin(-g)
   *        g = 1 : one point at the bottom (0,-R)
   *        g > 1 : one point in the flow on the y-axis, y = -R (g + sqrt(g^2-1))
   *   Lift per unit span  L' = rho V Gamma            (Kutta-Joukowski)
   *   Lift coefficient    cl = L'/(q * 2R) = Gamma/(V R)   (reference length 2R)
   */
  function rotatingCylinderAnalytic({ V = 1, R = 1, Gamma = 0 } = {}) {
    const g = Gamma / (4 * Math.PI * V * R);
    let stagnation;
    if (g < 1 - 1e-12) {
      const t1 = Math.asin(-g), t2 = Math.PI - t1;
      stagnation = [t1, t2].map((t) => ({ x: R * Math.cos(t), y: R * Math.sin(t) }));
    } else if (g <= 1 + 1e-12) {
      stagnation = [{ x: 0, y: -R }];
    } else {
      stagnation = [{ x: 0, y: -R * (g + Math.sqrt(g * g - 1)) }];
    }
    return {
      g,
      stagnation,
      vTheta: (theta) => -2 * V * Math.sin(theta) - Gamma / (TWO_PI * R),
      cp: (theta) => 1 - Math.pow(2 * Math.sin(theta) + Gamma / (TWO_PI * R * V), 2),
      cl: Gamma / (V * R),
    };
  }

  /** Kutta-Joukowski: lift per unit span, L' = rho * V * Gamma. */
  function kuttaJoukowski(rho, V, Gamma) { return rho * V * Gamma; }

  Aero.Presets = Object.assign(Aero.Presets || {}, { rankineOval, rotatingCylinder });
  Aero.Analytic = { rankine: rankineAnalytic, rotatingCylinder: rotatingCylinderAnalytic };
  Aero.Lift = { kuttaJoukowski };
})(typeof globalThis !== 'undefined' ? globalThis : window);
