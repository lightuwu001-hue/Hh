/**
 * @gdt/core — Cubic-Bezier Evaluator (pure function of normalized time)
 */

import type { CubicBezierValue } from '@gdt/schema';

/** Evaluates CSS/token cubic-bezier([x1, y1, x2, y2]) at normalized time t in [0, 1] */
export function evaluateCubicBezier(bezier: CubicBezierValue, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = bezier;
  if (x1 === y1 && x2 === y2) return t;

  const sampleCurveX = (u: number) =>
    (((1 - 3 * x2 + 3 * x1) * u + (3 * x2 - 6 * x1)) * u + 3 * x1) * u;
  const sampleCurveY = (u: number) =>
    (((1 - 3 * y2 + 3 * y1) * u + (3 * y2 - 6 * y1)) * u + 3 * y1) * u;
  const sampleDerivX = (u: number) =>
    (3 * (1 - 3 * x2 + 3 * x1) * u + 2 * (3 * x2 - 6 * x1)) * u + 3 * x1;

  let u = t;
  for (let i = 0; i < 6; i++) {
    const err = sampleCurveX(u) - t;
    if (Math.abs(err) < 1e-5) break;
    const d = sampleDerivX(u);
    if (Math.abs(d) < 1e-6) break;
    u -= err / d;
  }
  u = Math.max(0, Math.min(1, u));
  return sampleCurveY(u);
}
