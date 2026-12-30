/* ============================================================================
 * linalg.js -- tiny dense linear solver (needed by the panel method)
 * ----------------------------------------------------------------------------
 * Gaussian elimination with partial pivoting, O(n^3). Fine for the few hundred
 * panels we will ever use (n = 400 -> ~2e7 operations, well under a second).
 * Matrices are stored ROW-MAJOR in a flat Float64Array: A[i*n + j].
 * ========================================================================== */
(function (root) {
  'use strict';
  const Aero = (root.Aero = root.Aero || {});

  /**
   * Solve A x = b. Inputs are NOT modified. Throws if A is (numerically) singular.
   * @param {Float64Array|number[]} A  n*n row-major
   * @param {Float64Array|number[]} b  length n
   * @param {number} n
   * @returns {Float64Array} x
   */
  function solve(A, b, n) {
    const M = Float64Array.from(A), x = Float64Array.from(b);
    let scale = 0;
    for (let i = 0; i < n * n; i++) scale = Math.max(scale, Math.abs(M[i]));
    for (let k = 0; k < n; k++) {
      // partial pivoting: bring the largest entry in column k (rows k..n-1) to row k
      let p = k, best = Math.abs(M[k * n + k]);
      for (let i = k + 1; i < n; i++) {
        const v = Math.abs(M[i * n + k]);
        if (v > best) { best = v; p = i; }
      }
      if (best < 1e-13 * scale) throw new Error('linalg.solve: matrix is singular to working precision');
      if (p !== k) {
        for (let j = 0; j < n; j++) { const t = M[k * n + j]; M[k * n + j] = M[p * n + j]; M[p * n + j] = t; }
        const t = x[k]; x[k] = x[p]; x[p] = t;
      }
      // eliminate below the pivot
      for (let i = k + 1; i < n; i++) {
        const f = M[i * n + k] / M[k * n + k];
        if (f === 0) continue;
        for (let j = k; j < n; j++) M[i * n + j] -= f * M[k * n + j];
        x[i] -= f * x[k];
      }
    }
    // back substitution
    for (let i = n - 1; i >= 0; i--) {
      let s = x[i];
      for (let j = i + 1; j < n; j++) s -= M[i * n + j] * x[j];
      x[i] = s / M[i * n + i];
    }
    return x;
  }

  Aero.Linalg = { solve };
})(typeof globalThis !== 'undefined' ? globalThis : window);
