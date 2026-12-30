/* ============================================================================
 * streamlines.js -- trace streamlines of ANY velocity field by integration
 * ----------------------------------------------------------------------------
 * Unlike contouring psi, this needs no stream function, so it has no branch
 * cut problem and works for the panel method (which has no simple psi).
 * A streamline obeys dx/ds = V/|V| (s = arc length). We integrate it with the
 * classic 4th-order Runge-Kutta scheme; the error per step is O(ds^5).
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = (root.Aero = root.Aero || {});

  /**
   * @param vel   function (x,y) -> {u,v}
   * @param x0,y0 seed point
   * @param opt   { ds=0.02 step length, maxSteps=3000, direction=+1 (downstream) or -1,
   *                bounds:{xmin,xmax,ymin,ymax}, stop:(x,y)=>bool (e.g. inside the body) }
   * @returns {x:number[], y:number[], reason:string}  reason = why tracing ended
   */
  function trace(vel, x0, y0, opt = {}) {
    const ds = (opt.ds || 0.02) * (opt.direction === -1 ? -1 : 1);
    const maxSteps = opt.maxSteps || 3000, b = opt.bounds, stop = opt.stop;
    const dir = (x, y) => {
      const w = vel(x, y), m = Math.hypot(w.u, w.v);
      return m > 1e-12 && m === m ? [w.u / m, w.v / m] : null;
    };
    const xs = [x0], ys = [y0];
    let x = x0, y = y0, reason = 'maxSteps';
    for (let n = 0; n < maxSteps; n++) {
      const k1 = dir(x, y); if (!k1) { reason = 'stagnation/NaN'; break; }
      const k2 = dir(x + 0.5 * ds * k1[0], y + 0.5 * ds * k1[1]); if (!k2) { reason = 'stagnation/NaN'; break; }
      const k3 = dir(x + 0.5 * ds * k2[0], y + 0.5 * ds * k2[1]); if (!k3) { reason = 'stagnation/NaN'; break; }
      const k4 = dir(x + ds * k3[0], y + ds * k3[1]); if (!k4) { reason = 'stagnation/NaN'; break; }
      x += (ds / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
      y += (ds / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
      if (stop && stop(x, y)) { reason = 'stop'; break; }
      xs.push(x); ys.push(y);
      if (b && (x < b.xmin || x > b.xmax || y < b.ymin || y > b.ymax)) { reason = 'bounds'; break; }
    }
    return { x: xs, y: ys, reason };
  }

  Aero.Streamlines = { trace };
})(typeof globalThis !== 'undefined' ? globalThis : window);
