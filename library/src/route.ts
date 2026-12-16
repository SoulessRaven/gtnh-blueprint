// Routes for the cable and pipe components: a list of corner points, each step
// to the next a straight line along one axis, expanded to every block on it.
import type { Vec3 } from "./model";

/** Every block of the route once, in order, or a problem message. */
export function routeBlocks(tag: string, path?: Vec3[], at?: Vec3, to?: Vec3): Vec3[] | string {
  const points = path ?? (at ? (to ? [at, to] : [at]) : []);
  if (!points.length) return `${tag}: give path, or at (and to)`;
  const order: Vec3[] = [];
  const seen = new Set<string>();
  const add = (p: Vec3) => { const k = p.join(); if (!seen.has(k)) { seen.add(k); order.push(p); } };
  add(points[0]);
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]];
    const diff = [0, 1, 2].filter(k => a[k] !== b[k]);
    if (diff.length > 1) return `${tag}: the route from ${a.join(", ")} to ${b.join(", ")} is not a straight line along one axis; add a corner point`;
    if (!diff.length) continue;
    const k = diff[0], step = Math.sign(b[k] - a[k]);
    const cur = a.slice() as Vec3;
    while (cur[k] !== b[k]) { cur[k] += step; add(cur.slice() as Vec3); }
  }
  return order;
}

/** Whether p is inside a Structure of this size. */
export const insideSize = ([w, h, l]: Vec3) => (p: Vec3) => p[0] >= 0 && p[1] >= 0 && p[2] >= 0 && p[0] < w && p[1] < h && p[2] < l;
