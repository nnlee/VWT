/* ============================================================================
 * panels.js -- PHYSICS MODULE, STAGE 3a: constant-strength SOURCE panel method
 * ----------------------------------------------------------------------------
 * Needs linalg.js. Reference: Anderson, "Fundamentals of Aerodynamics", Ch. 3,
 * "Numerical source panel method" (Sec. 3.17 in the 4th ed. -- please verify;
 * Anderson's sign/ordering conventions differ slightly from ours in places,
 * see the notes below).
 *
 * IDEA. Replace the body by N straight panels. Put a sheet of sources of
 * UNKNOWN constant strength lambda_j (per unit length) on panel j. Add the
 * uniform freestream. Demand that the flow does not penetrate the body at the
 * midpoint ("control point") of every panel:
 *
 *        V_inf . n_i  +  sum_j  lambda_j * I_ij  = 0        (i = 1..N)
 *
 * where I_ij is the normal velocity at control point i caused by a UNIT-strength
 * source panel j. This is an N x N linear system. Then the tangential
 * velocity at each control point gives Cp = 1 - (Vt/V_inf)^2.
 *
 * LIMITATION BUILT INTO THE METHOD: a source-only model cannot produce
 * circulation, so it can never produce lift (d'Alembert paradox). Lifting flow
 * needs vortex panels + the Kutta condition (Stage 3b).
 *
 * CONVENTIONS (important; the formulas below rely on them)
 *  - Vertices are ordered CLOCKWISE (as seen with y up). fromVertices() reverses
 *    counter-clockwise input for you.
 *  - Panel j runs from vertex j to vertex j+1 (the polygon is closed).
 *  - Unit tangent t_j points from vertex j to j+1.
 *  - Unit normal n_j = (-t_y, t_x), i.e. t rotated 90 deg COUNTER-clockwise.
 *    For clockwise ordering this points OUT of the body.
 *    (t, n) is then a right-handed frame, which the influence formulas need.
 *  - Control point i = midpoint of panel i.
 *  - Freestream: speed V at angle alpha (rad) above +x.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero;
  const TWO_PI = 2 * Math.PI, FOUR_PI = 4 * Math.PI;

  // ---------------------------------------------------------------------------
  // GEOMETRY
  // ---------------------------------------------------------------------------

  /**
   * Build panel geometry from M distinct vertices (the polygon closes itself;
   * do not repeat the first point). Returns an object with, for panels j=0..N-1:
   *   x[j], y[j]   start vertex (x[N],y[N] repeat vertex 0)
   *   xc[j], yc[j] control point (midpoint)
   *   s[j]         length
   *   tx,ty        unit tangent      nx,ny   unit outward normal
   *   reversed     true if the input was counter-clockwise and was flipped
   */
  function fromVertices(xs, ys) {
    let X = Array.from(xs), Y = Array.from(ys);
    const n0 = X.length;
    if (n0 < 3) throw new Error('need at least 3 vertices');
    // shoelace formula: signed area; negative = clockwise (y up)
    let area2 = 0;
    for (let i = 0; i < n0; i++) { const k = (i + 1) % n0; area2 += X[i] * Y[k] - X[k] * Y[i]; }
    let reversed = false;
    if (area2 > 0) { X.reverse(); Y.reverse(); reversed = true; }   // make clockwise
    if (area2 === 0) throw new Error('degenerate polygon (zero area)');
    const N = n0;
    const g = {
      N, reversed, area: Math.abs(area2) / 2,
      x: new Float64Array(N + 1), y: new Float64Array(N + 1),
      xc: new Float64Array(N), yc: new Float64Array(N), s: new Float64Array(N),
      tx: new Float64Array(N), ty: new Float64Array(N), nx: new Float64Array(N), ny: new Float64Array(N),
    };
    for (let i = 0; i < N; i++) { g.x[i] = X[i]; g.y[i] = Y[i]; }
    g.x[N] = X[0]; g.y[N] = Y[0];
    for (let j = 0; j < N; j++) {
      const dx = g.x[j + 1] - g.x[j], dy = g.y[j + 1] - g.y[j], s = Math.hypot(dx, dy);
      if (!(s > 0)) throw new Error('zero-length panel at index ' + j);
      g.s[j] = s; g.tx[j] = dx / s; g.ty[j] = dy / s;
      g.nx[j] = -g.ty[j]; g.ny[j] = g.tx[j];
      g.xc[j] = 0.5 * (g.x[j] + g.x[j + 1]); g.yc[j] = 0.5 * (g.y[j] + g.y[j + 1]);
    }
    /** ray-casting point-in-polygon test */
    g.contains = (px, py) => {
      let inside = false;
      for (let j = 0; j < N; j++) {
        const x1 = g.x[j], y1 = g.y[j], x2 = g.x[j + 1], y2 = g.y[j + 1];
        if ((y1 > py) !== (y2 > py) && px < ((x2 - x1) * (py - y1)) / (y2 - y1) + x1) inside = !inside;
      }
      return inside;
    };
    return g;
  }

  /** Circle of radius R with N panels, vertices ON the circle, starting at (cx+R, cy) going clockwise. */
  function circle(R, N, cx = 0, cy = 0) {
    const xs = [], ys = [];
    for (let k = 0; k < N; k++) { const t = (-TWO_PI * k) / N; xs.push(cx + R * Math.cos(t)); ys.push(cy + R * Math.sin(t)); }
    return fromVertices(xs, ys);
  }

  /**
   * Ellipse with semi-axes a (along x) and b (along y), N panels. Vertices are
   * equally spaced in the parameter phi (x = a cos phi), which automatically
   * clusters panels near the two ends, like "cosine spacing" on an airfoil.
   * Starts at the rear point (a, 0) and goes clockwise.
   */
  function ellipse(a, b, N) {
    const xs = [], ys = [];
    for (let k = 0; k < N; k++) { const t = (-TWO_PI * k) / N; xs.push(a * Math.cos(t)); ys.push(b * Math.sin(t)); }
    return fromVertices(xs, ys);
  }

  // ---------------------------------------------------------------------------
  // INFLUENCE OF ONE SOURCE PANEL  (closed form)
  // ---------------------------------------------------------------------------
  /**
   * Velocity at (x,y) induced by panel j carrying source strength `lam`.
   * Work in the panel's own frame: xi along the panel (0..s), eta along its
   * normal. Integrating point sources lam*dxi'/(2 pi r) along the panel gives
   *     u_xi  = (lam/4pi) ln[ (xi^2 + eta^2) / ((xi-s)^2 + eta^2) ]
   *     u_eta = (lam/2pi) [ atan2(eta, xi - s) - atan2(eta, xi) ]
   * (the second bracket is the angle the panel subtends at the point).
   * Then rotate back to x,y.
   * Special cases: a point ON the panel has u_eta = +-lam/2 (a jump across the
   * sheet): at eta = +0 we return +lam/2 (the outer side). At a panel END
   * point the log is infinite -> NaN. The panel's own control point is
   * handled separately (self-influence = lam/2 normal, 0 tangential).
   */
  function panelVelocity(g, j, lam, x, y) {
    const dx = x - g.x[j], dy = y - g.y[j];
    const xi = dx * g.tx[j] + dy * g.ty[j];
    let eta = dx * g.nx[j] + dy * g.ny[j];
    const s = g.s[j];
    // A point lying ON the sheet (|eta| ~ rounding error, e.g. a panel's own control point
    // computed through the global frame) must get the OUTER-side value (+lambda/2), not a
    // random sign from a -1e-17 eta. Snap tiny |eta| to exactly +0.
    if (Math.abs(eta) < 1e-12 * s) eta = 0;
    const r1 = xi * xi + eta * eta, r2 = (xi - s) * (xi - s) + eta * eta;
    const tiny = 1e-24 * s * s;
    if (r1 < tiny || r2 < tiny) return { u: NaN, v: NaN };
    const uxi = (lam / FOUR_PI) * Math.log(r1 / r2);
    const ueta = (lam / TWO_PI) * (Math.atan2(eta, xi - s) - Math.atan2(eta, xi));
    return { u: uxi * g.tx[j] + ueta * g.nx[j], v: uxi * g.ty[j] + ueta * g.ny[j] };
  }

  /**
   * Influence matrices of UNIT-strength source panels at the control points:
   *   An[i*N+j] = normal component (along n_i) at control point i due to panel j
   *   At[i*N+j] = tangential component (along t_i)
   * Self-influence: An_ii = 1/2, At_ii = 0.
   * DUALITY (used by the lifting solvers): a unit VORTEX panel's velocity is the
   * source panel's velocity rotated 90 deg CLOCKWISE, (u,v) -> (v,-u). Hence for vortex panels
   *   normal influence  Bn = -At,   tangential influence  Bt = +An
   * (self: Bn_ii = 0, Bt_ii = 1/2: the sheet's own tangential velocity on its outer side).
   */
  function influence(g) {
    const N = g.N, An = new Float64Array(N * N), At = new Float64Array(N * N);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        if (i === j) { An[i * N + j] = 0.5; At[i * N + j] = 0; continue; }
        const w = panelVelocity(g, j, 1, g.xc[i], g.yc[i]);
        An[i * N + j] = w.u * g.nx[i] + w.v * g.ny[i];
        At[i * N + j] = w.u * g.tx[i] + w.v * g.ty[i];
      }
    }
    return { An, At };
  }

  /**
   * Velocity at (x,y) induced by a VORTEX panel j of strength gam (gam > 0 clockwise,
   * Anderson's convention): the source-panel velocity rotated 90 deg clockwise.
   * A point on the sheet gets the OUTER-side value (tangential +gam/2 along t).
   */
  function panelVelocityVortex(g, j, gam, x, y) {
    const w = panelVelocity(g, j, gam, x, y);
    return { u: w.v, v: -w.u };
  }

  // ---------------------------------------------------------------------------
  // SOLVER
  // ---------------------------------------------------------------------------
  /**
   * Solve the source-panel problem for a body `g` in a freestream.
   * @param g   geometry from fromVertices/circle/ellipse
   * @param opt {V=1, alpha=0 (rad)}
   * @returns {
   *   lambda[j]   source strength per unit length on panel j
   *   Vt[i]       tangential velocity at control point i (along +t, i.e. clockwise)
   *   Cp[i]       pressure coefficient 1 - (Vt/V)^2 at control point i
   *   flux        sum_j lambda_j s_j  (should be ~0 for a closed body)
   *   velocity(x,y)  full velocity (freestream + all panels) anywhere
   *   force()     {cx,cy} pressure-force coefficients per unit reference length (see below)
   * }
   */
  function solveSource(g, opt = {}) {
    const V = opt.V === undefined ? 1 : opt.V, alpha = opt.alpha || 0;
    const N = g.N, Vx = V * Math.cos(alpha), Vy = V * Math.sin(alpha);
    const { An, At } = influence(g);
    const rhs = new Float64Array(N);
    for (let i = 0; i < N; i++) rhs[i] = -(Vx * g.nx[i] + Vy * g.ny[i]);
    const lambda = Aero.Linalg.solve(An, rhs, N);

    const Vt = new Float64Array(N), Cp = new Float64Array(N);
    let flux = 0;
    for (let i = 0; i < N; i++) {
      let vt = Vx * g.tx[i] + Vy * g.ty[i];
      for (let j = 0; j < N; j++) vt += lambda[j] * At[i * N + j];
      Vt[i] = vt; Cp[i] = 1 - (vt * vt) / (V * V);
      flux += lambda[i] * g.s[i];
    }
    const velocity = (x, y) => {
      let u = Vx, v = Vy;
      for (let j = 0; j < N; j++) { const w = panelVelocity(g, j, lambda[j], x, y); u += w.u; v += w.v; }
      return { u, v };
    };
    // Pressure force on the body from the pressures on the panels.
    // Force = -sum_i (p_i - p_inf) n_i s_i  and (p - p_inf) = q Cp, so
    // force/q = -sum Cp_i s_i n_i. Returned as {fx, fy} = force/q (units of length).
    // Divide by a reference length (e.g. chord) to get cd, cl-like coefficients.
    const force = () => {
      let fx = 0, fy = 0;
      for (let i = 0; i < N; i++) { fx -= Cp[i] * g.s[i] * g.nx[i]; fy -= Cp[i] * g.s[i] * g.ny[i]; }
      return { fx, fy };
    };
    return { geom: g, V, alpha, lambda, Vt, Cp, flux, velocity, force };
  }


  // ---------------------------------------------------------------------------
  // LIFTING SOLVERS (Kutta condition)
  // ---------------------------------------------------------------------------
  // Shared post-processing: Cp, force, lift coefficients, velocity field.
  function finishLifting(g, V, alpha, lambda, gamma, Vt, extra) {
    const N = g.N, Vx = V * Math.cos(alpha), Vy = V * Math.sin(alpha);
    const Cp = new Float64Array(N);
    for (let i = 0; i < N; i++) Cp[i] = 1 - (Vt[i] * Vt[i]) / (V * V);
    // circulation, Anderson sign: positive = clockwise. Sum of vortex strength x length.
    let Gamma = 0;
    for (let j = 0; j < N; j++) Gamma += (Array.isArray(gamma) || gamma instanceof Float64Array ? gamma[j] : gamma) * g.s[j];
    let xmin = Infinity, xmax = -Infinity;
    for (let j = 0; j < N; j++) { xmin = Math.min(xmin, g.x[j]); xmax = Math.max(xmax, g.x[j]); }
    const chord = xmax - xmin;
    const force = () => {                          // force/q = -sum Cp s n   (see solveSource)
      let fx = 0, fy = 0;
      for (let i = 0; i < N; i++) { fx -= Cp[i] * g.s[i] * g.nx[i]; fy -= Cp[i] * g.s[i] * g.ny[i]; }
      return { fx, fy };
    };
    const F = force();
    const velocity = (x, y) => {
      let u = Vx, v = Vy;
      for (let j = 0; j < N; j++) {
        if (lambda) { const w = panelVelocity(g, j, lambda[j], x, y); u += w.u; v += w.v; }
        const gj = Array.isArray(gamma) || gamma instanceof Float64Array ? gamma[j] : gamma;
        const w = panelVelocityVortex(g, j, gj, x, y); u += w.u; v += w.v;
      }
      return { u, v };
    };
    return Object.assign({
      geom: g, V, alpha, lambda, gamma, Gamma, Vt, Cp, chord, velocity, force,
      // Kutta-Joukowski: L' = rho V Gamma  ->  cl = L'/(q c) = 2 Gamma/(V c)
      cl: (2 * Gamma) / (V * chord),
      // lift/drag from integrating the pressure on the panels (perpendicular / parallel to the freestream)
      clp: (-F.fx * Math.sin(alpha) + F.fy * Math.cos(alpha)) / chord,
      cdp: (F.fx * Math.cos(alpha) + F.fy * Math.sin(alpha)) / chord,
    }, extra || {});
  }

  /**
   * HESS-SMITH lifting method: source panels (strength lambda_j, N unknowns) PLUS one
   * constant vortex strength gamma spread over ALL panels (1 unknown).
   *   no penetration at every control point (N equations)
   *   Kutta condition:  Vt at the two trailing-edge panels cancel:  Vt_k1 + Vt_k2 = 0
   * (N+1 equations, N+1 unknowns: a square, well-conditioned system.)
   * Trailing-edge panels default to g.kutta = [first panel, last SURFACE panel].
   * Circulation Gamma = gamma * perimeter (clockwise positive).
   */
  function solveHessSmith(g, opt = {}) {
    const V = opt.V === undefined ? 1 : opt.V, alpha = opt.alpha || 0;
    const N = g.N, M = N + 1, Vx = V * Math.cos(alpha), Vy = V * Math.sin(alpha);
    const [k1, k2] = opt.kutta || g.kutta || [0, N - 1];
    const { An, At } = influence(g);
    const A = new Float64Array(M * M), b = new Float64Array(M);
    for (let i = 0; i < N; i++) {
      let bn = 0;                                       // sum_j Bn_ij = -sum_j At_ij
      for (let j = 0; j < N; j++) { A[i * M + j] = An[i * N + j]; bn -= At[i * N + j]; }
      A[i * M + N] = bn;
      b[i] = -(Vx * g.nx[i] + Vy * g.ny[i]);
    }
    for (let j = 0; j < N; j++) A[N * M + j] = At[k1 * N + j] + At[k2 * N + j];
    let kg = 0; for (let j = 0; j < N; j++) kg += An[k1 * N + j] + An[k2 * N + j];   // Bt = An
    A[N * M + N] = kg;
    b[N] = -(Vx * (g.tx[k1] + g.tx[k2]) + Vy * (g.ty[k1] + g.ty[k2]));
    const sol = Aero.Linalg.solve(A, b, M);
    const lambda = sol.slice(0, N), gamma = sol[N];
    const Vt = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let vt = Vx * g.tx[i] + Vy * g.ty[i];
      for (let j = 0; j < N; j++) vt += lambda[j] * At[i * N + j] + gamma * An[i * N + j];
      Vt[i] = vt;
    }
    return finishLifting(g, V, alpha, lambda, gamma, Vt, { method: 'hess-smith', kutta: [k1, k2] });
  }

  /**
   * PURE VORTEX panels, one strength gamma_j per panel (Anderson Sec. 4.10 style).
   * For a closed contour the N no-penetration equations are almost linearly dependent
   * (circulation is undetermined), so ONE of them is replaced by the Kutta condition
   * Vt_k1 + Vt_k2 = 0. By default we drop the equation of the leading-edge panel
   * (smallest x); opt.dropRow overrides (used by a test of insensitivity).
   * REQUIRES AN ODD PANEL COUNT (see the error text below): measured on NACA 0012, N = 160 gives
   * gamma in [-23, 23] with a sawtooth and a 50% wrong pressure-integrated lift, while N = 161 is clean.
   */
  function solveVortex(g, opt = {}) {
    const V = opt.V === undefined ? 1 : opt.V, alpha = opt.alpha || 0;
    const N = g.N, Vx = V * Math.cos(alpha), Vy = V * Math.sin(alpha);
    if (N % 2 === 0 && !opt.allowEven) {
      throw new Error('solveVortex: use an ODD number of panels. With constant-strength vortex panels the ' +
        'no-penetration matrix has a second (sawtooth, gamma_j = (-1)^j) near-null mode when N is even; it contaminates ' +
        'gamma and Cp (circulation stays right, pressures do not). Use solveHessSmith, or pass {allowEven:true} to see the failure.');
    }
    const [k1, k2] = opt.kutta || g.kutta || [0, N - 1];
    const { An, At } = influence(g);
    let ir = opt.dropRow;
    if (ir === undefined) { ir = 0; for (let i = 1; i < N; i++) if (g.xc[i] < g.xc[ir]) ir = i; }
    const A = new Float64Array(N * N), b = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      if (i === ir) continue;
      for (let j = 0; j < N; j++) A[i * N + j] = -At[i * N + j];               // Bn = -At
      b[i] = -(Vx * g.nx[i] + Vy * g.ny[i]);
    }
    for (let j = 0; j < N; j++) A[ir * N + j] = An[k1 * N + j] + An[k2 * N + j];   // Bt = An
    b[ir] = -(Vx * (g.tx[k1] + g.tx[k2]) + Vy * (g.ty[k1] + g.ty[k2]));
    const gamma = Aero.Linalg.solve(A, b, N);
    const Vt = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      let vt = Vx * g.tx[i] + Vy * g.ty[i];
      for (let j = 0; j < N; j++) vt += gamma[j] * An[i * N + j];
      Vt[i] = vt;
    }
    return finishLifting(g, V, alpha, null, gamma, Vt, { method: 'vortex', kutta: [k1, k2], droppedRow: ir });
  }

  Aero.Panels = { fromVertices, circle, ellipse, panelVelocity, panelVelocityVortex, influence, solveSource, solveHessSmith, solveVortex };
})(typeof globalThis !== 'undefined' ? globalThis : window);
