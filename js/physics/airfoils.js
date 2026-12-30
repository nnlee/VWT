/* ============================================================================
 * airfoils.js -- airfoil geometry, presets and a one-call analysis API (panel method)
 * ----------------------------------------------------------------------------
 * Needs panels.js. Reference: Anderson, Ch. 4, "Airfoil nomenclature" (NACA
 * 4-digit series: digits = max camber m (% chord), its position p (tenths of
 * chord), max thickness t (% chord)); the thickness formula is Abbott & von
 * Doenhoff's (not derived in Anderson).
 *
 *   camber line   yc = (m/p^2)(2 p x - x^2)                 0 <= x <= p
 *                 yc = (m/(1-p)^2)((1-2p) + 2 p x - x^2)     p <= x <= 1
 *   half-thickness yt = 5 t (0.2969 sqrt(x) - 0.1260 x - 0.3516 x^2 + 0.2843 x^3 - a4 x^4)
 *                 a4 = 0.1015 (classic: TE has finite thickness, about 0.2% chord for a 10% airfoil, "open")
 *                 a4 = 0.1036 (modified: thickness exactly 0 at x = 1, "closed")
 *   surfaces      x_u = x - yt sin(theta),  y_u = yc + yt cos(theta)
 *                 x_l = x + yt sin(theta),  y_l = yc - yt cos(theta),  theta = atan(dyc/dx)
 * Chord = 1, leading edge at the origin, trailing edge at (1,0).
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero;

  /** Parse "2412" -> {m:0.02, p:0.4, t:0.12} */
  function parse(code) {
    if (code && typeof code === 'object') {                   // generic NACA 4-digit: {m, p, t} as FRACTIONS of the chord (m=0.025, p=0.35, t=0.12)
      const { m, p, t } = code;
      if (!(m >= 0 && m <= 0.15) || !(p >= 0 && p < 1) || !(t === undefined || (t > 0 && t <= 0.4))) throw new Error('NACA 4-digit parameters out of range: ' + JSON.stringify(code));
      return { m, p, t };
    }
    const s = String(code);
    if (!/^\d{4}$/.test(s)) throw new Error('NACA 4-digit code expected, got ' + code);
    return { m: +s[0] / 100, p: +s[1] / 10, t: +s.slice(2) / 100 };
  }

  // ---- NACA 5-digit "standard" mean lines 210..250 (Abbott & von Doenhoff, Table 6-? / Eq. for the
  //      "three-digit" camber lines). First digit 2 -> design cl = 0.3; digits 2-3 = 2 x (position of
  //      max camber, tenths of chord / 2): "230" -> p = 0.15. Constants (m, k1) for each line:
  const FIVE = { '210': { m: 0.0580, k1: 361.4 }, '220': { m: 0.1260, k1: 51.64 }, '230': { m: 0.2025, k1: 15.957 },
                 '240': { m: 0.2900, k1: 6.643 }, '250': { m: 0.3910, k1: 3.230 } };
  /** Parse "23012" -> {line:'230', m, k1, t:0.12, designCl:0.3} */
  function parse5(code) {
    const s = String(code);
    if (!/^\d{5}$/.test(s) || !FIVE[s.slice(0, 3)]) throw new Error('NACA 5-digit code 210xx..250xx expected, got ' + code);
    return Object.assign({ line: s.slice(0, 3), t: +s.slice(3) / 100, designCl: 0.15 * +s[0] }, FIVE[s.slice(0, 3)]);
  }
  const is5 = (code) => typeof code !== 'object' && String(code).length === 5;

  /** Camber line height and slope at chordwise position x (0..1). Works for 4- and 5-digit codes. */
  function camber(code, x) {
    if (is5(code)) {
      // yc = (k1/6)[x^3 - 3 m x^2 + m^2 (3 - m) x]   for x < m;   yc = (k1 m^3 / 6)(1 - x)   for x >= m
      const { m, k1 } = parse5(code);
      if (x < m) return { yc: (k1 / 6) * (x * x * x - 3 * m * x * x + m * m * (3 - m) * x), dyc: (k1 / 6) * (3 * x * x - 6 * m * x + m * m * (3 - m)) };
      return { yc: (k1 * m * m * m / 6) * (1 - x), dyc: -(k1 * m * m * m) / 6 };
    }
    const { m, p } = parse(code);
    if (m === 0 || p === 0) return { yc: 0, dyc: 0 };
    if (x < p) return { yc: (m / (p * p)) * (2 * p * x - x * x), dyc: ((2 * m) / (p * p)) * (p - x) };
    return { yc: (m / ((1 - p) * (1 - p))) * ((1 - 2 * p) + 2 * p * x - x * x), dyc: ((2 * m) / ((1 - p) * (1 - p))) * (p - x) };
  }

  /** Half-thickness at x. closedTE selects the -0.1036 x^4 coefficient. Same formula for 4- and 5-digit. */
  function thickness(code, x, closedTE = true) {
    const t = is5(code) ? parse5(code).t : parse(code).t, a4 = closedTE ? 0.1036 : 0.1015;
    return 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - a4 * x * x * x * x);
  }

  /**
   * Generic panelled airfoil from a camber line + thickness distribution, cosine spacing.
   * N surface panels split between lower (nl) and upper (nu) surface. For even N the two halves are
   * identical; odd N is allowed because solveVortex REQUIRES an odd panel count.
   */
  function buildThickened(camberFn, thickFn, N, closedTE) {
    if (!(N >= 4) || N !== Math.floor(N)) throw new Error('N must be an integer >= 4');
    const nl = Math.floor(N / 2), nu = N - nl, xs = [], ys = [];
    const pt = (x, upper) => {
      const { yc, dyc } = camberFn(x), yt = thickFn(x), th = Math.atan(dyc);
      return upper ? [x - yt * Math.sin(th), yc + yt * Math.cos(th)] : [x + yt * Math.sin(th), yc - yt * Math.cos(th)];
    };
    const cosx = (k, n) => 0.5 * (1 + Math.cos((Math.PI * k) / n));
    for (let k = 0; k <= nl; k++) { const [x, y] = pt(cosx(k, nl), false); xs.push(x); ys.push(y); }                 // lower: TE -> LE
    for (let k = nu - 1; k >= (closedTE ? 1 : 0); k--) { const [x, y] = pt(cosx(k, nu), true); xs.push(x); ys.push(y); }  // upper: LE -> TE
    const g = Aero.Panels.fromVertices(xs, ys);
    g.kutta = [0, N - 1];
    return g;
  }

  /**
   * Panelled NACA 4-digit airfoil with cosine spacing.
   * @param code     "0012", "2412", ...
   * @param N        number of SURFACE panels (any integer >= 4; odd N needed for solveVortex).
   *                 Open TE adds one short base panel.
   * @param opt      {closedTE=true}
   * Vertices are clockwise starting at the trailing edge: along the LOWER surface to the
   * leading edge, then along the UPPER surface back to the trailing edge.
   * The returned geometry has .kutta = [0, N-1]: the two trailing-edge surface panels.
   */
  function naca4(code, N, opt = {}) {
    parse(code);                                                   // validates
    const closedTE = opt.closedTE !== false;
    return buildThickened((x) => camber(code, x), (x) => thickness(code, x, closedTE), N, closedTE);
  }

  /** Panelled NACA 5-digit airfoil (standard mean lines 210..250 only, e.g. "23012"). Same conventions as naca4. */
  function naca5(code, N, opt = {}) {
    parse5(code);
    const closedTE = opt.closedTE !== false;
    return buildThickened((x) => camber(code, x), (x) => thickness(code, x, closedTE), N, closedTE);
  }

  /**
   * Zero-lift angle from THIN AIRFOIL THEORY (Anderson Ch. 4):
   *   alpha_L0 = -(1/pi) * integral_0^pi (dz/dx)(cos(theta) - 1) dtheta,   x = (1 - cos(theta))/2
   * Returned in radians. Evaluated with the midpoint rule (spectrally accurate here).
   */
  function thinAirfoilAlphaL0(code, M = 4000) {
    let s = 0;
    for (let k = 0; k < M; k++) {
      const th = (Math.PI * (k + 0.5)) / M, x = 0.5 * (1 - Math.cos(th));
      s += camber(code, x).dyc * (Math.cos(th) - 1);
    }
    return -(s * Math.PI / M) / Math.PI;
  }

  /**
   * Quarter-chord pitching-moment coefficient from THIN AIRFOIL THEORY (Anderson Ch. 4, Eq. 4.64):
   *   c_m,c/4 = (pi/4)(A2 - A1),   A_n = (2/pi) * integral_0^pi (dz/dx) cos(n theta) dtheta.
   * Independent of alpha. Positive = nose up. Midpoint rule in theta. Accepts a code or {m, p}.
   */
  function thinAirfoilCmC4(code, M = 4000) {
    let s1 = 0, s2 = 0;
    for (let k = 0; k < M; k++) { const th = (Math.PI * (k + 0.5)) / M, d = camber(code, 0.5 * (1 - Math.cos(th))).dyc; s1 += d * Math.cos(th); s2 += d * Math.cos(2 * th); }
    const A1 = (2 / M) * s1, A2 = (2 / M) * s2;
    return (Math.PI / 4) * (A2 - A1);
  }

  /**
   * Design ("ideal") lift coefficient of the camber line from thin airfoil theory:
   * the cl at which the leading-edge singularity vanishes, cl_i = pi A1 = 2 * integral_0^pi (dz/dx) cos(theta) dtheta.
   * (Anderson Ch. 4: cl = pi (2 A0 + A1) and A0 = 0 at the ideal angle.) The NACA 230 line was designed for 0.3.
   */
  function thinAirfoilDesignCl(code, M = 4000) {
    let s = 0;
    for (let k = 0; k < M; k++) { const th = (Math.PI * (k + 0.5)) / M; s += camber(code, 0.5 * (1 - Math.cos(th))).dyc * Math.cos(th); }
    return 2 * s * Math.PI / M;
  }

  // ===========================================================================
  // JOUKOWSKI AIRFOILS (exact potential-flow solution available)
  // ===========================================================================
  // Circle of radius R centred at z0 = (-ex, ey) passing through z = b = 1, mapped by w = z + b^2/z.
  // The point z = b maps to the CUSPED trailing edge w = 2b. Anderson Ch. 4 (conformal-mapping /
  // Joukowski transformation; page blank). The solution is the lifting cylinder (Stage 2) pulled through the map:
  //   dF/dz' = V e^{-i alpha} - V R^2 e^{i alpha}/z'^2 + i Gamma/(2 pi z'),   z' = z - z0,
  //   Gamma = 4 pi V R sin(alpha - delta),  delta = atan2(-ey, b + ex)     (Kutta at z = b),
  //   surface speed = |dF/dz'| / |dw/dz|,   dw/dz = 1 - b^2/z^2.
  // The geometry is normalised to chord 1 with the leading edge at the origin (Cp and cl are unaffected).
  function joukowski(N, opt = {}) {
    const ex = opt.ex === undefined ? 0.1 : opt.ex, ey = opt.ey || 0, b = 1;
    if (!(N >= 4) || N !== Math.floor(N)) throw new Error('N must be an integer >= 4');
    const R = Math.hypot(b + ex, ey), delta = Math.atan2(-ey, b + ex), TWO_PI = 2 * Math.PI;
    const wOf = (p) => {                         // airfoil point for circle angle p
      const zx = -ex + R * Math.cos(p), zy = ey + R * Math.sin(p), d = zx * zx + zy * zy;
      return [zx + (b * b * zx) / d, zy - (b * b * zy) / d];
    };
    let xmin = Infinity, xmax = -Infinity;
    for (let k = 0; k < 8000; k++) { const x = wOf((TWO_PI * k) / 8000)[0]; xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); }
    const chord = xmax - xmin, ph = [], xs = [], ys = [];
    for (let k = 0; k <= N; k++) ph.push(delta - (TWO_PI * k) / N);                      // clockwise from the trailing edge
    for (let k = 0; k < N; k++) { const w = wOf(ph[k]); xs.push((w[0] - xmin) / chord); ys.push(w[1] / chord); }
    const g = Aero.Panels.fromVertices(xs, ys);
    g.kutta = [0, N - 1];
    g.cuspedTE = true;      // zero-angle trailing edge: Hess-Smith is poor here, analyze() uses vortex panels (odd N)
    // exact solution for angle of attack alpha (radians); Cp does not depend on V
    g.exact = (alpha) => {
      const Gam = 4 * Math.PI * R * Math.sin(alpha - delta);                              // per unit V (V = 1)
      const CpAt = (i) => {
        const p = 0.5 * (ph[i] + ph[i + 1]), zpx = R * Math.cos(p), zpy = R * Math.sin(p);
        const zx = zpx - ex, zy = zpy + ey;                                              // z = z' + z0 ... z0 = (-ex, ey)
        const c2 = zpx * zpx - zpy * zpy, s2 = 2 * zpx * zpy, d2 = c2 * c2 + s2 * s2;    // z'^2 and |z'^2|^2
        const t1x = Math.cos(-alpha), t1y = Math.sin(-alpha);                            // e^{-i alpha}
        const t2x = R * R * (Math.cos(alpha) * c2 + Math.sin(alpha) * s2) / d2;           // R^2 e^{i alpha} / z'^2
        const t2y = R * R * (Math.sin(alpha) * c2 - Math.cos(alpha) * s2) / d2;
        const r2 = zpx * zpx + zpy * zpy, t3x = (Gam / TWO_PI) * zpy / r2, t3y = (Gam / TWO_PI) * zpx / r2;   // i Gamma/(2 pi z')
        const dFx = t1x - t2x + t3x, dFy = t1y - t2y + t3y;
        const zz = zx * zx + zy * zy, mx = 1 - (b * b * (zx * zx - zy * zy)) / (zz * zz), my = (b * b * 2 * zx * zy) / (zz * zz);   // dw/dz = 1 - b^2/z^2
        const sp = Math.hypot(dFx, dFy) / Math.hypot(mx, my);
        return 1 - sp * sp;
      };
      return { cl: (2 * Gam) / chord, Gamma: Gam / chord, CpAt };                         // cl = 2 Gamma/(V c)
    };
    return g;
  }

  // ===========================================================================
  // PRESETS and the one-call analysis API (used by the Stage 4 UI)
  // ===========================================================================
  // (A cambered Joukowski, joukowski(N,{ex:0.09,ey:0.06}), also works for lift but its Cp near the leading edge shows an
  //  odd/even ripple of 0.02-0.1 with pure vortex panels, so it is not offered to students.)
  const PRESETS = [
    { id: 'naca0012', label: 'NACA 0012', note: 'symmetric, 12% thick', build: (N) => naca4('0012', N), code: '0012' },
    { id: 'naca2412', label: 'NACA 2412', note: '2% camber at 40% chord, 12% thick', build: (N) => naca4('2412', N), code: '2412' },
    { id: 'naca4412', label: 'NACA 4412', note: '4% camber at 40% chord, 12% thick', build: (N) => naca4('4412', N), code: '4412' },
    { id: 'naca23012', label: 'NACA 23012', note: '5-digit: design cl 0.3, camber forward (15%), 12% thick', build: (N) => naca5('23012', N), code: '23012' },
    { id: 'flatplate', label: 'Thin flat plate', note: 'symmetric NACA-type section 2% thick (a true zero-thickness plate cannot be panelled)', build: (N) => naca4('0002', N), code: '0002' },
    { id: 'joukowski-sym', label: 'Joukowski (symmetric)', note: '~11% thick, cusped trailing edge, exact solution known', build: (N) => joukowski(N, { ex: 0.09, ey: 0 }) },
  ];
  const DEFAULT_N = 160;

  /** Preset list for menus: [{id, label, note}] */
  const list = () => PRESETS.map(({ id, label, note }) => ({ id, label, note }));
  const find = (id) => { const p = PRESETS.find((q) => q.id === id); if (!p) throw new Error('unknown airfoil preset: ' + id + ' (try: ' + PRESETS.map((q) => q.id).join(', ') + ')'); return p; };

  /** Panelled geometry of a preset (chord 1, LE at the origin, TE at (1,0), clockwise from the TE). */
  function preset(id, N) { return find(id).build(N === undefined ? DEFAULT_N : N); }

  /**
   * ANALYZE one airfoil at one angle of attack with a lifting panel method.
   * @param o  {airfoil: preset id | geometry object, alpha (RADIANS), V = 1, N = 160,
   *            method = 'auto' | 'hess-smith' | 'vortex'}
   * METHOD CHOICE ('auto'): Hess-Smith (source + constant vortex) for every finite-angle trailing edge (all NACA
   * presets). Geometries flagged cuspedTE (Joukowski) use pure vortex panels with ODD N, because Hess-Smith is
   * inaccurate and Kutta-pair-sensitive at a zero-angle cusp (measured: 3% cl error at N = 160 vs 0.04% for
   * vortex panels). For a preset id the panel count is bumped to the next odd number when the vortex method is used.
   * @returns  {id, method, N, V, alpha, chord,
   *            cl   = best lift estimate: 2 Gamma/(V c) for Hess-Smith, pressure integration for vortex panels
   *            clGamma, clPressure (both, for comparison), Gamma,
   *            x[], y[] (control points), upper[] (true on the upper surface), Cp[], Vt[],
   *            cn, ca (force coefficients normal/parallel to the chord), cmC4, cmLE (pitching moment, nose-up positive,
   *            about the quarter chord / leading edge), xcp (centre of pressure x/c, null if cn ~ 0),
   *            minCp {value, x, y}, stagnation {x, y} (front stagnation point), velocity(x,y), contains(x,y),
   *            geom, warnings[]}
   */
  function analyze(o) {
    const V = o.V === undefined ? 1 : o.V, alpha = o.alpha || 0;
    let N = o.N === undefined ? DEFAULT_N : o.N;
    const isId = typeof o.airfoil === 'string', warnings = [];
    let method = o.method || 'auto';
    let geom = isId ? null : o.airfoil;
    if (isId) {
      const probe = method === 'auto' ? preset(o.airfoil, Math.max(N, 4)) : null;     // only to read the cuspedTE flag
      if (method === 'auto') method = probe.cuspedTE ? 'vortex' : 'hess-smith';
      if (method === 'vortex' && N % 2 === 0) N += 1;
      geom = (probe && probe.N === N) ? probe : preset(o.airfoil, N);
    } else if (method === 'auto') {
      method = geom.cuspedTE && geom.N % 2 === 1 ? 'vortex' : 'hess-smith';
      if (geom.cuspedTE && method === 'hess-smith') warnings.push('Cusped trailing edge with an even panel count: using Hess-Smith, which is only accurate to about 3% in lift here. Use an odd N for vortex panels.');
    }
    // Vortex panels: replace the equation of a panel on the middle of the upper surface by the Kutta condition.
    // (The default, the leading-edge panel, is a poor choice for the Joukowski airfoils: measured Cp errors up to
    // 3.4 vs 0.18 at N = 161, cambered case; the choice barely changes cl.)
    const sol = method === 'vortex' ? Aero.Panels.solveVortex(geom, { V, alpha, dropRow: Math.floor((3 * geom.N) / 4) }) : Aero.Panels.solveHessSmith(geom, { V, alpha });
    const n = geom.N, upper = [];
    let iMin = 0;
    let iLE = 0; for (let k = 1; k < n; k++) if (geom.x[k] < geom.x[iLE]) iLE = k;       // leading-edge vertex; panels from here on are upper
    for (let i = 0; i < n; i++) { upper.push(i >= iLE); if (sol.Cp[i] < sol.Cp[iMin]) iMin = i; }
    // Front stagnation point: the one place where Vt (positive along the clockwise-from-TE tangent, i.e. on the
    // upper surface) changes sign from negative (lower surface) to positive (upper). Interpolate linearly.
    let stag = null;
    for (let i = 0; i < n - 1; i++) {
      if (sol.Vt[i] < 0 && sol.Vt[i + 1] >= 0) {
        const f = -sol.Vt[i] / (sol.Vt[i + 1] - sol.Vt[i]);
        stag = { x: geom.xc[i] + f * (geom.xc[i + 1] - geom.xc[i]), y: geom.yc[i] + f * (geom.yc[i + 1] - geom.yc[i]) };
        break;
      }
    }
    warnings.push('Inviscid potential flow: no boundary layer, no stall, no drag. Realistic only well below stall (roughly |alpha| < 10 degrees).',
      'Cp on the trailing-edge panels is only accurate to a few percent; lift is not affected.');
    if (Math.abs(alpha) > Aero.deg(15)) warnings.push('Large angle of attack: a real airfoil has stalled by now; the potential-flow lift is far too high.');
    // PRESSURE FORCE AND MOMENT by integrating Cp over the panels (all per unit span, divided by q and by c or c^2).
    // The pressure force on panel i is -Cp_i s_i n_i (n = outward normal). The moment about a point (xr, yr) is
    // Mz = sum[(x - xr) Fy - (y - yr) Fx], counter-clockwise positive; the textbook "nose-up positive" moment is -Mz.
    // Body frame: x along the chord, so cn = Fy/c is the force normal to the chord, ca = Fx/c the force along it.
    const xLE = geom.x[iLE], yLE = geom.y[iLE], c = sol.chord;
    let fx = 0, fy = 0, mC4 = 0, mLE = 0;
    for (let i = 0; i < n; i++) {
      const dF = -sol.Cp[i] * geom.s[i], Fx = dF * geom.nx[i], Fy = dF * geom.ny[i];
      fx += Fx; fy += Fy;
      mC4 += (geom.xc[i] - (xLE + 0.25 * c)) * Fy - (geom.yc[i] - yLE) * Fx;
      mLE += (geom.xc[i] - xLE) * Fy - (geom.yc[i] - yLE) * Fx;
    }
    const cn = fy / c, ca = fx / c, cmC4 = -mC4 / (c * c), cmLE = -mLE / (c * c);
    const xcp = Math.abs(cn) > 0.02 ? -cmLE / cn : null;           // centre of pressure, in chords behind the leading edge
    return {
      id: isId ? o.airfoil : 'custom', method, N: n, V, alpha, chord: sol.chord, cn, ca, cmC4, cmLE, xcp,
      cl: method === 'vortex' ? sol.clp : sol.cl, clGamma: sol.cl, clPressure: sol.clp, Gamma: sol.Gamma,
      x: geom.xc, y: geom.yc, upper, Cp: sol.Cp, Vt: sol.Vt,
      minCp: { value: sol.Cp[iMin], x: geom.xc[iMin], y: geom.yc[iMin] }, stagnation: stag,
      velocity: sol.velocity, contains: geom.contains, geom, warnings,
    };
  }

  /**
   * Lift curve of a preset: cl(alpha) at each angle (DEGREES in the list), plus a least-squares line.
   * @param id  preset id (or geometry)    @param o  {alphasDeg = [-4,-2,...,10], N = 160}
   * @returns {method, N, alphaDeg[], cl[] (best estimate, see analyze), clp[] (pressure integration), slope (per radian), alphaL0 (radians, zero-lift angle from the fit), slopeOver2pi}
   */
  function liftCurve(id, o = {}) {
    const al = o.alphasDeg || [-4, -2, 0, 2, 4, 6, 8, 10], N = o.N === undefined ? DEFAULT_N : o.N;
    const cl = [], clp = []; let method = null, Nused = null;
    for (const d of al) { const r = analyze({ airfoil: id, alpha: Aero.deg(d), N }); cl.push(r.cl); clp.push(r.clPressure); method = r.method; Nused = r.N; }
    // fit cl = slope (alpha - alphaL0) in radians
    const a = al.map(Aero.deg), n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mc = cl.reduce((s, v) => s + v, 0) / n;
    let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (a[i] - ma) * (cl[i] - mc); sxx += (a[i] - ma) ** 2; }
    const slope = sxy / sxx, alphaL0 = ma - mc / slope;
    return { method, N: Nused, alphaDeg: al.slice(), cl, clp, slope, alphaL0, slopeOver2pi: slope / (2 * Math.PI) };
  }

  Aero.Airfoils = { parse, parse5, camber, thickness, naca4, naca5, thinAirfoilAlphaL0, thinAirfoilDesignCl, thinAirfoilCmC4, joukowski, list, preset, analyze, liftCurve, DEFAULT_N };
})(typeof globalThis !== 'undefined' ? globalThis : window);
