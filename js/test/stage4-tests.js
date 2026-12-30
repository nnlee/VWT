/* stage4-tests.js -- tests of the UI's geometry helpers (js/ui/flowtools.js) against closed-form flows.
 * These helpers decide what the student SEES (where the bodies and stagnation points are), so they get tests too. */
(function (root) {
  'use strict';
  const Aero = root.Aero;
  Aero.runStage4Tests = function () {
    const UI = Aero.UI, results = [], PI = Math.PI;
    const add = (group, name, ref, pass, expected, actual) => results.push({ group, name, ref, pass: !!pass, expected: String(expected), actual: String(actual) });
    const near = (g, n, ref, act, exp, tol) => add(g, n, ref, Math.abs(act - exp) <= tol, `${exp.toFixed(6)} +- ${tol}`, `${act.toFixed(8)} (err ${Math.abs(act - exp).toExponential(1)})`);
    const win = { xmin: -3, xmax: 3, ymin: -2.5, ymax: 2.5 };
    const velOf = (els) => (x, y) => Aero.Flow.velocity(els, x, y);
    const area = (p) => { let a = 0; for (let i = 0, j = p.x.length - 1; i < p.x.length; j = i++) a += p.x[j] * p.y[i] - p.x[i] * p.y[j]; return Math.abs(a) / 2; };
    const sortX = (a) => a.slice().sort((p, q) => p.x - q.x);

    // ---- AA. stagnation points
    {
      const g = 'AA. Stagnation points';
      const cyl = sortX(UI.findStagnation(velOf(Aero.Presets.cylinder({ V: 1, R: 1 })), win));
      add(g, 'cylinder: exactly two stagnation points', 'Anderson: (+-R, 0)', cyl.length === 2, 2, cyl.length);
      near(g, 'cylinder: left stagnation point x = -R', 'Ch. 3', cyl[0].x, -1, 1e-8); near(g, 'cylinder: right stagnation point x = +R', 'Ch. 3', cyl[1].x, 1, 1e-8);
      const lift = sortX(UI.findStagnation(velOf(Aero.Presets.rotatingCylinder({ V: 1, R: 1, Gamma: 2 * PI })), win));
      near(g, 'lifting cylinder, Gamma = 2 pi: stagnation points at sin(theta) = -Gamma/(4 pi V R): y = -0.5', 'Anderson, lifting cylinder', lift[0].y, -0.5, 1e-8);
      near(g, 'lifting cylinder: x = -sqrt(1 - 0.25)', 'Anderson', lift[0].x, -Math.sqrt(0.75), 1e-8);
      const ra = sortX(UI.findStagnation(velOf(Aero.Presets.rankineOval({ V: 1, Lambda: 3, a: 1 })), win));
      near(g, 'Rankine oval (Lambda 3, a 1, V 1): x_s = a sqrt(1 + Lambda/(pi V a))', 'Anderson, Rankine oval', ra[1].x, Math.sqrt(1 + 3 / PI), 1e-8);
      const hb = UI.findStagnation(velOf([Aero.uniform({ V: 1 }), Aero.source({ strength: 3, x0: 0, y0: 0 })]), win);
      add(g, 'half body: one stagnation point at x = -Lambda/(2 pi V)', 'Anderson, half body', hb.length === 1 && Math.abs(hb[0].x + 3 / (2 * PI)) < 1e-8 && Math.abs(hb[0].y) < 1e-8, (-3 / (2 * PI)).toFixed(6), hb.length ? hb[0].x.toFixed(8) : 'none');
      add(g, 'no stagnation point for a free vortex or a source-sink pair without a stream', 'V is never 0 there', UI.findStagnation(velOf([Aero.vortex({ gamma: 4 })]), win).length === 0 && UI.findStagnation(velOf([Aero.source({ strength: 3, x0: -1 }), Aero.source({ strength: -3, x0: 1 })]), win).length === 0, 'true', 'checked');
      const big = sortX(UI.findStagnation(velOf(Aero.Presets.rotatingCylinder({ V: 1, R: 1, Gamma: 14 })), win)).sort((p, q) => p.y - q.y);
      const G = 14 / (4 * PI), yOut = -(G + Math.sqrt(G * G - 1)), yIn = -(G - Math.sqrt(G * G - 1));
      add(g, 'lifting cylinder with Gamma > 4 pi V R (G = Gamma/(4 pi V R) = 1.114): the stagnation point has left the surface, at y = -(G + sqrt(G^2 - 1)); a second one sits INSIDE the cylinder at y = -(G - sqrt(G^2 - 1))', 'Anderson', big.length === 2 && Math.abs(big[0].y - yOut) < 1e-7 && Math.abs(big[1].y - yIn) < 1e-7 && Math.abs(big[0].x) < 1e-7, `${yOut.toFixed(6)} and ${yIn.toFixed(6)}`, big.map((p) => `(${p.x.toExponential(1)}, ${p.y.toFixed(7)})`).join(' '));
      add(g, 'empty flow (V = 0 everywhere): reports no stagnation points instead of thousands', 'guard', UI.findStagnation(velOf([]), win).length === 0, 0, UI.findStagnation(velOf([]), win).length);
    }

    // ---- AB. bodies (closed dividing streamlines)
    {
      const g = 'AB. Closed bodies';
      const f = (els) => UI.findBodies(velOf(els), win);
      let r = f(Aero.Presets.cylinder({ V: 1, R: 1 }));
      add(g, 'cylinder: one body, area = pi R^2 within 0.5%, contains (0,0), not (0,1.2)', 'geometry', r.bodies.length === 1 && Math.abs(area(r.bodies[0]) / PI - 1) < 5e-3 && UI.inPolygon(r.bodies[0], 0, 0) && !UI.inPolygon(r.bodies[0], 0, 1.2), 'true', r.bodies.length ? `${r.bodies.length} body, area/pi = ${(area(r.bodies[0]) / PI).toFixed(4)}` : 'none');
      r = f(Aero.Presets.rotatingCylinder({ V: 1, R: 1, Gamma: 2 * PI }));
      add(g, 'lifting cylinder (stagnation points on the surface): one body, area = pi within 0.5%', 'geometry', r.bodies.length === 1 && Math.abs(area(r.bodies[0]) / PI - 1) < 5e-3, 'true', r.bodies.length ? (area(r.bodies[0]) / PI).toFixed(4) : 'none');
      r = f(Aero.Presets.rotatingCylinder({ V: 1, R: 1, Gamma: 14 }));
      const outer = r.bodies.find((p) => Math.abs(p.bbox[2] + 1.605190) < 5e-3);
      add(g, 'lifting cylinder with the stagnation point OFF the surface: the dividing streamline is a teardrop (a loop back to its own stagnation point) enclosing the cylinder: reaches y = -1.6052, contains the origin, area between 1.05 pi and 1.4 pi', 'dividing streamline loops back to its own stagnation point', !!outer && UI.inPolygon(outer, 0, 0) && area(outer) > 1.05 * PI && area(outer) < 1.4 * PI, 'true', outer ? `area ${(area(outer) / PI).toFixed(3)} pi, y range [${outer.bbox[2].toFixed(4)}, ${outer.bbox[3].toFixed(4)}]` : 'not found');
      r = f(Aero.Presets.rankineOval({ V: 1, Lambda: 3, a: 1 }));
      add(g, 'Rankine oval: one body containing both the source and the sink, spanning x = +-sqrt(1 + 3/pi) = +-1.398', 'Anderson', r.bodies.length === 1 && UI.inPolygon(r.bodies[0], -1, 0) && UI.inPolygon(r.bodies[0], 1, 0) && Math.abs(r.bodies[0].bbox[1] - Math.sqrt(1 + 3 / PI)) < 0.02, 'true', r.bodies.length ? `x range [${r.bodies[0].bbox[0].toFixed(3)}, ${r.bodies[0].bbox[1].toFixed(3)}]` : 'none');
      add(g, 'half body (open) and free vortex and source-sink pair: no closed body', 'not closed', f([Aero.uniform({ V: 1 }), Aero.source({ strength: 3 })]).bodies.length === 0 && f([Aero.vortex({ gamma: 4 })]).bodies.length === 0 && f([Aero.source({ strength: 3, x0: -1 }), Aero.source({ strength: -3, x0: 1 })]).bodies.length === 0, 'true', 'checked');
      add(g, 'the half body still returns its dividing streamline branches (drawn as an outline)', 'UI', f([Aero.uniform({ V: 1 }), Aero.source({ strength: 3 })]).branches.length === 2, 2, f([Aero.uniform({ V: 1 }), Aero.source({ strength: 3 })]).branches.length);
    }

    // ---- AC. evenly spaced streamlines
    {
      const g = 'AC. Evenly spaced streamlines';
      const b = { xmin: -2, xmax: 2, ymin: -1.5, ymax: 1.5 }, dsep = 0.2;
      const lines = UI.evenStreamlines(velOf([Aero.uniform({ V: 1 })]), b, { dsep });
      const ys = lines.map((l) => l.y[0]).sort((p, q) => p - q);
      let gap = Infinity, gapMax = 0; for (let i = 1; i < ys.length; i++) { gap = Math.min(gap, ys[i] - ys[i - 1]); gapMax = Math.max(gapMax, ys[i] - ys[i - 1]); }
      add(g, 'uniform flow: lines are straight and horizontal', 'streamlines of uniform flow', lines.every((l) => Math.max(...l.y) - Math.min(...l.y) < 1e-9), 'true', 'checked');
      add(g, 'uniform flow: spacing between neighbouring lines is between 0.99 dsep and 1.5 dsep (even, no holes)', 'Jobard-Lefer', gap > 0.99 * dsep && gapMax < 1.5 * dsep, `${(0.99 * dsep).toFixed(3)}..${(1.5 * dsep).toFixed(3)}`, `${gap.toFixed(4)}..${gapMax.toFixed(4)} (${lines.length} lines)`);
      add(g, 'lines are in FLOW order: x increases along every line in uniform flow', 'arrow direction', lines.every((l) => l.x[l.x.length - 1] > l.x[0]), 'true', 'checked');
      const vort = UI.evenStreamlines(velOf([Aero.vortex({ gamma: 4 })]), b, { dsep, sing: [{ x: 0, y: 0 }] });
      const rOf = (l) => Math.hypot(l.x[0], l.y[0]);
      add(g, 'free vortex: every line is a circle about the vortex (radius constant to 1e-4; measured 3e-6) and runs clockwise for Gamma > 0 (cross product of position and step is negative)', 'Anderson', vort.length > 5 && vort.every((l) => { const r0 = rOf(l); return l.x.every((x, i) => Math.abs(Math.hypot(x, l.y[i]) - r0) < 1e-4 * Math.max(1, r0)); }) && vort.every((l) => { const m = Math.floor(l.x.length / 2); return l.x[m] * l.y[m + 1] - l.y[m] * l.x[m + 1] < 0; }), 'true', `${vort.length} lines`);
      const cyl = Aero.Presets.cylinder({ V: 1, R: 1 }), body = UI.findBodies(velOf(cyl), { xmin: -3, xmax: 3, ymin: -2.5, ymax: 2.5 }).bodies;
      const hid = UI.evenStreamlines(velOf(cyl), { xmin: -3, xmax: 3, ymin: -2.5, ymax: 2.5 }, { dsep: 0.15, blocked: (x, y) => body.some((p) => UI.inPolygon(p, x, y)), sing: [{ x: 0, y: 0 }] });
      let inside = 0; hid.forEach((l) => l.x.forEach((x, i) => { if (Math.hypot(x, l.y[i]) < 0.98) inside++; }));
      add(g, 'cylinder with the interior blocked: no streamline point lies inside r < 0.98', 'body masking', inside === 0 && hid.length > 20, 'true', `${inside} points inside, ${hid.length} lines`);
    }

    // ---- AD. particle advection (UI.Particles.advance) against closed-form flows
    {
      const g = 'AD. Particle advection';
      const adv = (vel, p, dt, scale, maxPx) => UI.Particles.advance(vel, p, dt, scale, maxPx);
      let p = { x: 0.3, y: -0.2, speed: 0 };
      adv(velOf([Aero.uniform({ V: 1.3, alpha: 0.4 })]), p, 0.3, 100, 4);
      near(g, 'uniform flow V = 1.3 at alpha = 0.4: x after dt = 0.3 is x0 + V cos(alpha) dt', 'dx/dt = V', p.x, 0.3 + 1.3 * Math.cos(0.4) * 0.3, 1e-12);
      near(g, 'uniform flow: y after dt = 0.3', 'dx/dt = V', p.y, -0.2 + 1.3 * Math.sin(0.4) * 0.3, 1e-12);
      // free vortex Gamma = 4: clockwise, angular speed Gamma/(2 pi r^2), radius conserved
      const vort = velOf([Aero.vortex({ gamma: 4 })]), r0 = 1.5; p = { x: r0, y: 0, speed: 0 };
      for (let i = 0; i < 40; i++) adv(vort, p, 0.05, 100, 4);
      near(g, 'free vortex: radius conserved after 40 steps (dt 0.05)', 'closed streamlines are circles', Math.hypot(p.x, p.y), r0, 1e-7);
      near(g, 'free vortex Gamma = 4, r = 1.5, T = 2: angle swept = -Gamma T/(2 pi r^2) = -0.56588 rad (clockwise)', 'Anderson: V_theta = -Gamma/(2 pi r)', Math.atan2(p.y, p.x), -(4 * 2) / (2 * PI * r0 * r0), 1e-7);
      // sub-stepping: a LARGE time step over a fast flow still keeps the circle (needs several sub-steps)
      p = { x: 0.3, y: 0, speed: 0 };
      for (let i = 0; i < 10; i++) adv(vort, p, 0.05, 400, 4);
      near(g, 'free vortex at r = 0.3 (speed 2.1) with sub-stepping (maxPx 4 at 400 px/unit): radius conserved to 1e-6', 'sub-steps keep RK4 accurate', Math.hypot(p.x, p.y), 0.3, 1e-6);
      // cylinder: psi = V y (1 - R^2/r^2) is conserved and the speed matches the closed form
      const cyl = velOf(Aero.Presets.cylinder({ V: 1, R: 1 })), psiC = (x, y) => y * (1 - 1 / (x * x + y * y));
      p = { x: -2.5, y: 0.8, speed: 0 }; const psi0 = psiC(p.x, p.y); let dpsi = 0, dspeed = 0, steps = 0;
      while (p.x < 2.5 && steps < 4000) {
        adv(cyl, p, 0.01, 100, 4); steps++; dpsi = Math.max(dpsi, Math.abs(psiC(p.x, p.y) - psi0));
        const r2 = p.x * p.x + p.y * p.y, c2 = (p.x * p.x - p.y * p.y) / r2, V = Math.sqrt(1 - (2 * c2) / r2 + 1 / (r2 * r2));   // |V| = V sqrt(1 - 2 (R/r)^2 cos 2theta + (R/r)^4)
        dspeed = Math.max(dspeed, Math.abs(p.speed - V));
      }
      add(g, 'cylinder: a particle released at (-2.5, 0.8) crosses to x = 2.5; stream function conserved to 1e-6', 'psi = V y (1 - R^2/r^2)', p.x >= 2.5 && dpsi < 1e-6, 'true', `${steps} steps, max |dpsi| = ${dpsi.toExponential(2)}`);
      add(g, 'cylinder: along that path |V| agrees with V sqrt(1 - 2 (R/r)^2 cos 2 theta + (R/r)^4) (speed lags the position by one step, so tolerance 0.02)', 'Anderson, cylinder', dspeed < 0.02, '< 0.02', dspeed.toExponential(2));
      add(g, 'near a source (r = 1e-3, Lambda 3): speed 477, the particle would overshoot: advance() returns false so the caller re-spawns it', 'respawn rule', adv(velOf([Aero.source({ strength: 3 })]), { x: 1e-3, y: 0, speed: 0 }, 0.05, 100, 4) === false, 'false', 'checked');
      add(g, 'exactly on the source (NaN velocity): advance() returns false', 'respawn rule', adv(velOf([Aero.source({ strength: 3 })]), { x: 0, y: 0, speed: 0 }, 0.05, 100, 4) === false, 'false', 'checked');
      const rgb = (s) => UI.Particles.speedColor(s).split(',').map(Number);
      const [r0c, g0c, b0c] = rgb(0), [r1, g1, b1] = rgb(1), [r2c, g2, b2] = rgb(2.5);
      add(g, 'colour scale: s = 0 is blue, s = 1 is green, s >= 2 is red', 'display', b0c > r0c + 100 && g1 > r1 && g1 > b1 && r2c > b2 + 100 && rgb(2).join() === rgb(5).join(), 'true', `s0 ${rgb(0)} s1 ${rgb(1)} s2.5 ${rgb(2.5)}`);
    }

    // ---- AE. Airfoils tab: AirfoilView on top of Aero.Airfoils.analyze
    {
      const g = 'AE. Airfoil view';
      const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;left:-9999px;width:600px;height:400px'; document.body.appendChild(cv);
      const an = document.createElement('canvas'); an.style.cssText = cv.style.cssText; document.body.appendChild(an);
      const v = new UI.AirfoilView(cv, { animCanvas: an }); v.resize(); v.vp.scale = 320; v.vp.cx = 0.5; v.vp.cy = 0;
      v.set('naca2412', 6);
      const r = v.res;
      near(g, 'thin-airfoil cl for NACA 0012 at 5 deg is 2 pi alpha', 'Anderson Ch. 4', UI.thinAirfoilCl('naca0012', 5 * PI / 180), 2 * PI * 5 * PI / 180, 1e-12);
      near(g, 'thin-airfoil cl for NACA 2412 at alpha = alpha_L0 is zero (alpha_L0 about -2.1 deg)', 'Anderson Ch. 4', UI.thinAirfoilCl('naca2412', Aero.Airfoils.thinAirfoilAlphaL0('2412')), 0, 1e-12);
      add(g, 'AirfoilView.solve: cl(2412, 6 deg) is within 15% of the thin-airfoil value (thickness raises the slope by about 10%)', 'thin airfoil theory', Math.abs(r.cl / r.thinCl - 1) < 0.15 && r.cl > r.thinCl, 'true', `cl ${r.cl.toFixed(3)} vs ${r.thinCl.toFixed(3)}`);
      const w = r.velocity(-40, -40 * Math.tan(6 * PI / 180)); near(g, 'far upstream the speed is the freestream (|V| = 1 within 0.5%)', 'panel solution', Math.hypot(w.u, w.v), 1, 5e-3);
      const topY = (() => { let m = 0; for (let i = 0; i < r.geom.N; i++) if (Math.abs(r.geom.x[i] - 0.4) < 0.02) m = Math.max(m, r.geom.y[i]); return m; })();
      add(g, 'isBlocked: inside the airfoil, 0.001c above the upper surface (inside the gap) and on the surface are blocked; 0.03c above and far away are not', 'SURFACE_GAP rule', v.isBlocked(0.4, 0) && v.isBlocked(0.4, topY + 0.001) && !v.isBlocked(0.4, topY + 0.03) && !v.isBlocked(-3, 2), 'true', 'checked');
      v.compute();
      let nin = 0, npts = 0, nl = v.cache.lines.length;
      for (const L of v.cache.lines) for (let i = 0; i < L.x.length; i++) { npts++; if (r.contains(L.x[i], L.y[i]) || v.isBlocked(L.x[i], L.y[i])) nin++; }
      add(g, 'no streamline point is inside the airfoil or within the surface gap', 'numerical rule', nl > 15 && nin === 0, '> 15 lines, 0 bad points', `${nl} lines, ${npts} points, ${nin} bad`);
      let maxCp = -9; for (const c of r.Cp) maxCp = Math.max(maxCp, c);
      add(g, 'Cp reaches 1 (stagnation) within 0.03, and a stagnation point is reported near the leading edge (x/c < 0.05)', 'Bernoulli', maxCp > 0.97 && maxCp < 1.03 && r.stagnation && r.stagnation.x < 0.05, 'true', `max Cp ${maxCp.toFixed(3)}, stag x ${r.stagnation && r.stagnation.x.toFixed(3)}`);
      // particles: run the animation for 600 steps; none may sit inside the airfoil or the gap afterwards
      v.anim.setCount(); for (let k = 0; k < 600; k++) v.anim.update(0.016);
      let bad = 0, nanc = 0; for (let i = 0; i < v.anim.n; i++) { if (!isFinite(v.anim.x[i]) || !isFinite(v.anim.y[i])) nanc++; else if (r.contains(v.anim.x[i], v.anim.y[i])) bad++; }
      add(g, 'after 600 animation steps no particle is inside the airfoil and none is NaN', 'respawn rule', v.anim.n >= 60 && bad === 0 && nanc === 0, '0 inside, 0 NaN', `${v.anim.n} particles, ${bad} inside, ${nanc} NaN`);
      for (const id of Aero.Airfoils.list().map((p) => p.id)) { v.set(id, -12); v.set(id, 15); }
      add(g, 'every preset solves at -12 and 15 degrees without an error', 'robustness', !v.error && v.res && isFinite(v.res.cl), 'true', v.error || 'ok');
      cv.remove(); an.remove();
    }

    // ---- AF. Step 4 polish: exact Joukowski overlay and the Cp colour scale
    {
      const g = 'AF. Cp polish';
      const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;left:-9999px;width:600px;height:400px'; document.body.appendChild(cv);
      const v = new UI.AirfoilView(cv, {}); v.resize(); v.set('joukowski-sym', 6);
      const r = v.res; let maxd = 0;
      for (let i = 0; i < r.x.length; i++) if (r.x[i] > 0.03 && r.x[i] < 0.97) maxd = Math.max(maxd, Math.abs(r.Cp[i] - r.exactCp[i]));
      add(g, 'Joukowski 6 deg: panel Cp agrees with the exact Cp to 0.05 away from the ends (0.03 < x/c < 0.97)', 'Anderson Ch. 4 (exact, conformal mapping)', maxd < 0.05, '< 0.05', maxd.toFixed(4));
      near(g, 'Joukowski 6 deg: panel cl vs exact cl = 2 Gamma/(V c), within 0.5%', 'exact', r.cl / r.exactCl, 1, 5e-3);
      v.set('naca2412', 6); add(g, 'non-Joukowski presets have no exact solution (overlay disabled)', 'UI rule', v.res.exactCp === undefined, 'true', 'checked');
      const w = UI.cpRGB(0), s = UI.cpRGB(-2), p = UI.cpRGB(1);
      add(g, 'colour scale: Cp = 0 white, strong suction blue (b > r), stagnation red (r > b)', 'display', w.join() === '255,255,255' && s[2] > s[0] + 100 && p[0] > p[2] + 100 && UI.cpRGB(-1.5).join() === UI.cpRGB(-9).join(), 'true', `${w} | ${s} | ${p}`);
      v.opt.heat = true; v.compute();
      add(g, 'heat map is built when switched on (cache.heat) and not otherwise', 'UI', !!v.cache.heat && (v.opt.heat = false, v.compute(), !v.cache.heat), 'true', 'checked');
      cv.remove();
    }

    // ---- AG. reference frames, generic NACA 4-digit, Cp axis ticks
    {
      const g = 'AG. Frames and custom NACA';
      const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;left:-9999px;width:600px;height:400px'; document.body.appendChild(cv);
      const v = new UI.AirfoilView(cv, {}); v.resize(); v.vp.scale = 320; v.vp.cx = 0.5; v.vp.cy = 0;
      v.set('naca4412', 8);
      const a = 8 * PI / 180, r = v.res, bodyVel = v.velocity(), pts = [[0.3, 0.2], [0.7, -0.15], [-0.4, 0.3], [1.5, 0.1]];
      const bv = pts.map(([x, y]) => bodyVel(x, y));
      v.set(undefined, undefined, { frame: 'wind' });
      const wvel = v.velocity(); let maxd = 0, maxs = 0, rt = 0;
      pts.forEach(([x, y], i) => {
        const [X, Y] = v.toWind(x, y), w = wvel(X, Y), [bx, by] = v.toBody(X, Y);
        rt = Math.max(rt, Math.hypot(bx - x, by - y));
        maxs = Math.max(maxs, Math.abs(Math.hypot(w.u, w.v) - Math.hypot(bv[i].u, bv[i].v)));
        const c = Math.cos(-a), s = Math.sin(-a); maxd = Math.max(maxd, Math.hypot(w.u - (c * bv[i].u - s * bv[i].v), w.v - (s * bv[i].u + c * bv[i].v)));
      });
      add(g, 'toBody(toWind(p)) returns p (round trip)', 'rotation', rt < 1e-12, '< 1e-12', rt.toExponential(1));
      add(g, 'wind frame: speed at the rotated point equals the body-frame speed (a rotation changes no speeds), and the velocity vector is rotated by -alpha', 'frame invariance', maxs < 1e-12 && maxd < 1e-12, '< 1e-12', `${maxs.toExponential(1)} ${maxd.toExponential(1)}`);
      const far = wvel(-60, 0); near(g, 'wind frame: far upstream the flow is horizontal: u = 1', 'freestream along +x', far.u, 1, 5e-3); near(g, 'wind frame: far upstream v = 0', 'freestream along +x', far.v, 0, 5e-3);
      const sq = v.toWind(r.stagnation.x, r.stagnation.y), [sbx, sby] = v.toBody(sq[0], sq[1]);
      near(g, 'wind frame: the airfoil is pitched nose-up: the trailing edge (1,0) maps below the pivot line, y = -0.75 sin(alpha)', 'rotation about quarter chord', v.toWind(1, 0)[1], -0.75 * Math.sin(a), 1e-12);
      add(g, 'wind frame: isBlocked at the displayed image of an interior body point is true; far away false', 'frames', v.isBlocked(...v.toWind(0.4, 0.0)) && !v.isBlocked(-3, 2), 'true', 'checked');
      v.compute(); let nin = 0; for (const L of v.cache.lines) for (let i = 0; i < L.x.length; i++) if (v.isBlocked(L.x[i], L.y[i])) nin++;
      add(g, 'wind frame: streamlines computed (> 15), none enters the blocked zone', 'numerical rule', v.cache.lines.length > 15 && nin === 0, 'true', `${v.cache.lines.length} lines, ${nin} bad`);
      // custom NACA 4-digit
      const g1 = Aero.Airfoils.naca4({ m: 0.02, p: 0.4, t: 0.12 }, 80), g2 = Aero.Airfoils.naca4('2412', 80); let dg = 0; for (let i = 0; i < 80; i++) dg = Math.max(dg, Math.abs(g1.x[i] - g2.x[i]), Math.abs(g1.y[i] - g2.y[i]));
      add(g, 'custom NACA {m .02, p .4, t .12} reproduces the standard 2412 geometry exactly', 'NACA 4-digit', dg < 1e-14, '< 1e-14', dg.toExponential(1));
      v.set('naca4-custom', 5, { frame: 'body', custom: { m: 0.04, p: 0.4, t: 0.12 } }); const rc = v.res, r44 = Aero.Airfoils.analyze({ airfoil: 'naca4412', alpha: 5 * PI / 180 });
      near(g, 'custom NACA 4-4-12 gives the same cl as the 4412 preset', 'same geometry', rc.cl, r44.cl, 1e-9);
      near(g, 'thin-airfoil alpha_L0 of the custom camber line equals that of code "4412"', 'Anderson Ch. 4', Aero.Airfoils.thinAirfoilAlphaL0({ m: 0.04, p: 0.4 }), Aero.Airfoils.thinAirfoilAlphaL0('4412'), 1e-12);
      v.set(undefined, undefined, { custom: { m: 0.0275, p: 0.35, t: 0.085 } });
      add(g, 'a fractional custom airfoil (2.75%, 35%, 8.5%) solves: cl finite and above thin theory\'s zero-lift line', 'robustness', !v.error && isFinite(v.res.cl) && v.res.cl > v.res.thinCl * 0.95, 'true', v.error || `cl ${v.res.cl.toFixed(3)} thin ${v.res.thinCl.toFixed(3)}`);
      let thrown = false; try { Aero.Airfoils.naca4({ m: 0.02, p: 0.4, t: 0 }, 40); } catch (e) { thrown = true; }
      add(g, 'zero thickness is rejected with an error', 'validation', thrown, 'true', 'checked');
      // Cp axis ticks never closer than 16 px
      const cp = document.createElement('canvas'); cp.style.cssText = 'position:absolute;left:-9999px;width:300px;height:190px'; document.body.appendChild(cp);
      v.set('flatplate', 20, { frame: 'body' }); const labels = []; const ctx0 = cp.getContext('2d'), ft = ctx0.fillText; 
      CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { if (x < 36 && typeof t === 'number') labels.push(y); return ft.apply(this, arguments); };
      UI.drawCpPlot(cp, v.res, {}); CanvasRenderingContext2D.prototype.fillText = ft;
      labels.sort((p, q) => p - q); let mind = 1e9; for (let i = 1; i < labels.length; i++) mind = Math.min(mind, labels[i] - labels[i - 1]);
      add(g, 'Cp axis (flat plate, 20 deg): numeric labels are at least 16 px apart', 'readability', labels.length >= 3 && mind >= 15.99, '>= 16 px', `${labels.length} labels, min gap ${mind.toFixed(1)} px`);
      cv.remove(); cp.remove();
    }

    // ---- AH. pitching moment (Anderson Ch. 4)
    {
      const g = 'AH. Pitching moment';
      const A = Aero.Airfoils, an = (id, d) => A.analyze({ airfoil: id, alpha: d * PI / 180 });
      const s0 = an('naca0012', 5);
      // Thin theory says cm,c/4 = 0 for a symmetric section. A 12%-thick section in potential flow has a small NEGATIVE cm,c/4 that grows
      // with alpha (measured: -0.0013 per degree, converged in N: -0.0062/-0.0065/-0.0066 at N = 80/160/320), i.e. its aerodynamic centre is
      // about 0.26c, a thickness effect that thin-airfoil theory ignores.
      const s10 = an('naca0012', 10);
      add(g, 'symmetric NACA 0012: |cm,c/4| < 0.015 at 5 and 10 deg (thin theory: 0), negative, and growing with alpha', 'Anderson Ch. 4 (thin theory); thickness effect measured', Math.abs(s0.cmC4) < 0.015 && s10.cmC4 < s0.cmC4 && s0.cmC4 < 0 && Math.abs(s10.cmC4) < 0.015, 'true', `${s0.cmC4.toFixed(4)}, ${s10.cmC4.toFixed(4)}`);
      { const rj = an('joukowski-sym', 5), gj = rj.geom, ej = gj.exact(rj.alpha); let mj = 0;
        for (let i = 0; i < gj.N; i++) { const dF = -ej.CpAt(i) * gj.s[i]; mj += (gj.xc[i] - 0.25) * dF * gj.ny[i] - gj.yc[i] * dF * gj.nx[i]; }
        near(g, 'Joukowski 5 deg: panel cm,c/4 agrees with the moment integrated from the EXACT Cp (within 0.001)', 'Anderson Ch. 4, exact solution', rj.cmC4, -mj, 1e-3); }
      for (const code of ['2412', '4412', '23012']) {
        const r = an('naca' + code, 3), th = A.thinAirfoilCmC4(code);
        add(g, `NACA ${code}: panel cm,c/4 within 0.012 of thin-airfoil theory (pi/4)(A2 - A1) = ${th.toFixed(4)}`, 'Anderson Eq. 4.64', Math.abs(r.cmC4 - th) < 0.012 && th < 0, 'true', `${r.cmC4.toFixed(4)} vs ${th.toFixed(4)}`);
      }
      const a = an('naca4412', 6), a2 = an('naca4412', 0);
      add(g, 'NACA 4412: cm,c/4 changes by < 0.01 between 0 and 6 deg (it is nearly independent of alpha)', 'Anderson Ch. 4', Math.abs(a.cmC4 - a2.cmC4) < 0.01, 'true', (a.cmC4 - a2.cmC4).toFixed(4));
      near(g, 'moment transfer: cm,LE = cm,c/4 - cn/4 (exact identity for the same pressure integration)', 'statics', a.cmLE, a.cmC4 - 0.25 * a.cn, 1e-12);
      near(g, 'cl = cn cos(alpha) - ca sin(alpha) equals the pressure-integrated cl', 'resolving the force', a.cn * Math.cos(a.alpha) - a.ca * Math.sin(a.alpha), a.clPressure, 1e-9);
      add(g, 'centre of pressure of the 4412 at 6 deg lies between 0.2c and 0.5c (-cm,LE / cn)', 'Anderson Ch. 1', a.xcp > 0.2 && a.xcp < 0.5, 'true', a.xcp.toFixed(3));
      add(g, 'flat symmetric section at alpha = 0: no lift, so the centre of pressure is reported as null', 'definition', an('naca0012', 0).xcp === null, 'true', 'checked');
      near(g, 'thin-airfoil cm,c/4 of the custom {m .04, p .4} camber line equals that of code 4412', 'consistency', A.thinAirfoilCmC4({ m: 0.04, p: 0.4 }), A.thinAirfoilCmC4('4412'), 1e-12);
    }

    // ---- AI. JSON save / load (UI.IO)
    {
      const g = 'AI. Save and load';
      const IO = UI.IO, bad = (txt) => { const r = IO.parse(typeof txt === 'string' ? txt : JSON.stringify(txt)); return !r.ok; };
      const store = new UI.Store(); store.set(UI.PRESETS.find((p) => p.id === 'lifting').make().concat([Aero.source({ strength: -2.5, x0: 1.25, y0: -0.5 })]));
      const fake = { vp: { cx: 0.3, cy: -0.2, scale: 123 }, opt: { hideInterior: false, showStag: true, arrows: true, showLines: true, spacingPx: 22 } };
      const text = JSON.stringify(IO.flowToJSON(store.items, fake)), res = IO.parse(text);
      add(g, 'flow round trip: elements, view and options survive save -> text -> parse unchanged (the ids are not saved)', 'format v1',
        res.ok && res.data.tab === 'flow' && res.data.elements.length === store.items.length && res.data.elements.every((e, i) => Object.keys(e).every((k) => k === 'type' ? e.type === store.items[i].type : e[k] === store.items[i][k]) && !('id' in e)) && res.data.view.scale === 123 && res.data.options.hideInterior === false && res.data.options.spacingPx === 22, 'true', res.ok ? 'ok' : res.error);
      const av = { id: 'naca4-custom', alphaDeg: -3.5, custom: { m: 0.03, p: 0.5, t: 0.09 }, frame: 'wind', vp: fake.vp, opt: { showLines: true, showStag: false, arrows: true, cpSurface: false, heat: true, spacingPx: 12 } };
      const ra = IO.parse(JSON.stringify(IO.airfoilToJSON(av)));
      add(g, 'airfoil round trip: preset, alpha, custom parameters, frame and options survive', 'format v1', ra.ok && ra.data.airfoil === 'naca4-custom' && ra.data.alphaDeg === -3.5 && ra.data.custom.p === 0.5 && ra.data.frame === 'wind' && ra.data.options.heat === true && ra.data.options.showStag === false, 'true', ra.ok ? 'ok' : ra.error);
      const good = IO.flowToJSON(store.items, fake), clone = () => JSON.parse(JSON.stringify(good));
      const cases = [
        ['not JSON', '{oops'], ['wrong format tag', { format: 'x', version: 1, tab: 'flow', elements: [] }], ['wrong version', Object.assign(clone(), { version: 2 })],
        ['unknown element type', Object.assign(clone(), { elements: [{ type: 'rocket' }] })], ['prototype-name element type', Object.assign(clone(), { elements: [{ type: '__proto__' }] })],
        ['field is a string', Object.assign(clone(), { elements: [{ type: 'vortex', gamma: '3', x0: 0, y0: 0 }] })], ['field is null (what NaN becomes in JSON)', Object.assign(clone(), { elements: [{ type: 'vortex', gamma: null, x0: 0, y0: 0 }] })],
        ['field is huge (1e9)', Object.assign(clone(), { elements: [{ type: 'source', strength: 1e9, x0: 0, y0: 0 }] })], ['missing field', Object.assign(clone(), { elements: [{ type: 'source', strength: 1 }] })],
        ['101 elements', Object.assign(clone(), { elements: new Array(101).fill({ type: 'uniform', V: 1, alpha: 0 }) })], ['unknown tab', { format: 'aero-lab', version: 1, tab: 'moon' }],
        ['unknown airfoil id', { format: 'aero-lab', version: 1, tab: 'airfoil', airfoil: 'boeing747', alphaDeg: 0 }], ['alpha 80 deg', Object.assign(IO.airfoilToJSON(av), { alphaDeg: 80 })],
        ['custom thickness 0', Object.assign(IO.airfoilToJSON(av), { custom: { m: 0.02, p: 0.4, t: 0 } })],
      ];
      const failed = cases.filter(([, c]) => !bad(c)).map(([n]) => n);
      add(g, `${cases.length} malformed or hostile files are all rejected with a message (bad JSON, wrong format/version, unknown types, strings, null, huge numbers, missing fields, too many elements, bad airfoil, alpha, thickness)`, 'robustness', failed.length === 0, 'none accepted', failed.join('; ') || 'ok');
      const dirty = Object.assign(clone(), { evil: 'x', elements: [{ type: 'uniform', V: 1, alpha: 0, id: 99, extra: '<script>', constructor: 5 }], options: { hideInterior: true, showStag: 'yes', hack: true, spacingPx: 500 } }), rd = IO.parse(JSON.stringify(dirty));
      add(g, 'unknown fields are dropped: no "evil", no "id", no "extra"; invalid option values (a string, an out-of-range spacing) are ignored, valid ones kept', 'input hygiene',
        rd.ok && Object.keys(rd.data.elements[0]).sort().join() === 'V,alpha,type' && rd.data.options.hideInterior === true && !('showStag' in rd.data.options) && !('hack' in rd.data.options) && !('spacingPx' in rd.data.options) && !('evil' in rd.data), 'true', rd.ok ? JSON.stringify(rd.data.options) : rd.error);
      const bv = Object.assign(clone(), { view: { cx: 1e9, cy: 0, scale: 100 } }), rv = IO.parse(JSON.stringify(bv));
      add(g, 'an absurd view is ignored (file still loads, view = null) rather than blanking the canvas', 'input hygiene', rv.ok && rv.data.view === null, 'true', rv.ok ? 'ok' : rv.error);
      // the whole saved state really drives the physics: load the airfoil state and re-solve
      const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;left:-9999px;width:600px;height:400px'; document.body.appendChild(cv);
      const v = new UI.AirfoilView(cv, {}); v.resize(); v.set(ra.data.airfoil, ra.data.alphaDeg, { custom: ra.data.custom, frame: ra.data.frame });
      const ref = Aero.Airfoils.analyze({ airfoil: Aero.Airfoils.naca4({ m: 0.03, p: 0.5, t: 0.09 }, 160), alpha: -3.5 * PI / 180 });
      near(g, 'a loaded airfoil file reproduces the cl of the same airfoil solved directly', 'consistency', v.res.cl, ref.cl, 1e-9); cv.remove();
    }
    return results;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
