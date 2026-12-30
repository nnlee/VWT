/* ============================================================================
 * viewport.js -- world <-> pixel mapping with pan and zoom (equal x/y scale)
 * ----------------------------------------------------------------------------
 * World: x to the right, y UP (as in the textbook). Pixels: y down. All numbers
 * here are CSS pixels; the canvas backing store is scaled by devicePixelRatio
 * only inside resize(), so drawing code never needs to know about it.
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = root.Aero, UI = (Aero.UI = Aero.UI || {});

  class Viewport {
    constructor(canvas, opt = {}) {
      this.canvas = canvas; this.cx = opt.cx || 0; this.cy = opt.cy || 0; this.scale = opt.scale || 100;   // pixels per world unit
      this.home = { cx: this.cx, cy: this.cy, scale: this.scale };
      this.W = 100; this.H = 100; this.dpr = 1; this.onChange = () => {};
    }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.W = Math.max(50, Math.round(r.width)); this.H = Math.max(50, Math.round(r.height));
      this.dpr = root.devicePixelRatio || 1;
      this.canvas.width = Math.round(this.W * this.dpr); this.canvas.height = Math.round(this.H * this.dpr);
      const ctx = this.canvas.getContext('2d'); ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    px(x) { return this.W / 2 + (x - this.cx) * this.scale; }
    py(y) { return this.H / 2 - (y - this.cy) * this.scale; }
    wx(px) { return this.cx + (px - this.W / 2) / this.scale; }
    wy(py) { return this.cy - (py - this.H / 2) / this.scale; }
    bounds() { return { xmin: this.wx(0), xmax: this.wx(this.W), ymin: this.wy(this.H), ymax: this.wy(0) }; }
    panBy(dxPx, dyPx) { this.cx -= dxPx / this.scale; this.cy += dyPx / this.scale; this.onChange('pan'); }
    zoomAt(px, py, factor) {
      const wx = this.wx(px), wy = this.wy(py), s = Math.min(4000, Math.max(8, this.scale * factor));
      this.scale = s; this.cx = wx - (px - this.W / 2) / s; this.cy = wy + (py - this.H / 2) / s;
      this.onChange('zoom');
    }
    reset() { Object.assign(this, this.home); this.onChange('zoom'); }
  }
  UI.Viewport = Viewport;
})(typeof globalThis !== 'undefined' ? globalThis : window);
