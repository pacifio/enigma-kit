/* SVG path strings: connectors, arcs and chart lines. Pure functions – no DOM */

export type Point = { x: number; y: number };
const r = (v: number) => Math.round(v * 100) / 100;

/**
 * Right-angled connector with rounded corners. `down` leaves the bottom of a card, `right` its side. A straight line
 * keeps the same commands as a bent one, so the browser can animate from one to the other.
 */
export function elbow(a: Point, b: Point, radius = 8, axis: "down" | "right" = "down", bend = 0.5): string {
  if (axis === "right") {
    const mid = a.x + (b.x - a.x) * bend;
    const q = Math.max(0, Math.min(radius, Math.abs(b.y - a.y) / 2, Math.abs(mid - a.x), Math.abs(b.x - mid)));
    const sx = Math.sign(b.x - a.x) || 1;
    const sy = Math.sign(b.y - a.y);
    return `M${r(a.x)} ${r(a.y)}H${r(mid - q * sx)}Q${r(mid)} ${r(a.y)} ${r(mid)} ${r(a.y + q * sy)}V${r(b.y - q * sy)}Q${r(mid)} ${r(b.y)} ${r(mid + q * sx)} ${r(b.y)}H${r(b.x)}`;
  }
  const mid = a.y + (b.y - a.y) * bend;
  const q = Math.max(0, Math.min(radius, Math.abs(b.x - a.x) / 2, Math.abs(mid - a.y), Math.abs(b.y - mid)));
  const sx = Math.sign(b.x - a.x);
  const sy = Math.sign(b.y - a.y) || 1;
  return `M${r(a.x)} ${r(a.y)}V${r(mid - q * sy)}Q${r(a.x)} ${r(mid)} ${r(a.x + q * sx)} ${r(mid)}H${r(b.x - q * sx)}Q${r(b.x)} ${r(mid)} ${r(b.x)} ${r(mid + q * sy)}V${r(b.y)}`;
}

/** Soft S-curve between two ports, whichever way it runs */
export function curve(a: Point, b: Point, axis: "down" | "right" = "right", tension = 0.5): string {
  if (axis === "right") {
    const d = Math.max(16, Math.abs(b.x - a.x) * tension) * (b.x < a.x ? -1 : 1);
    return `M${r(a.x)} ${r(a.y)}C${r(a.x + d)} ${r(a.y)} ${r(b.x - d)} ${r(b.y)} ${r(b.x)} ${r(b.y)}`;
  }
  const d = Math.max(16, Math.abs(b.y - a.y) * tension) * (b.y < a.y ? -1 : 1);
  return `M${r(a.x)} ${r(a.y)}C${r(a.x)} ${r(a.y + d)} ${r(b.x)} ${r(b.y - d)} ${r(b.x)} ${r(b.y)}`;
}

/** A line back to an earlier step, drawn under (or over, with a negative depth) the row of cards */
export function loopBack(from: Point, to: Point, depth = 28, radius = 10): string {
  const s = Math.sign(depth) || 1;
  const q = Math.min(radius, Math.abs(depth), Math.abs(to.x - from.x) / 2);
  const dir = Math.sign(to.x - from.x) || -1;
  const y = (depth > 0 ? Math.max(from.y, to.y) : Math.min(from.y, to.y)) + depth;
  return `M${r(from.x)} ${r(from.y)}V${r(y - q * s)}Q${r(from.x)} ${r(y)} ${r(from.x + q * dir)} ${r(y)}H${r(to.x - q * dir)}Q${r(to.x)} ${r(y)} ${r(to.x)} ${r(y - q * s)}V${r(to.y)}`;
}

/** A line through these points with rounded corners. Only right angles */
export function bent(points: Point[], radius = 8): string {
  return points.map((p, i) => {
    const [a, b] = [points[i - 1], points[i + 1]];
    if (!a) return `M${r(p.x)} ${r(p.y)}`;
    if (!b) return `L${r(p.x)} ${r(p.y)}`;
    const [before, after] = [Math.hypot(p.x - a.x, p.y - a.y), Math.hypot(b.x - p.x, b.y - p.y)];
    const q = Math.min(radius, before / 2, after / 2);
    if (!q) return `L${r(p.x)} ${r(p.y)}`;
    return `L${r(p.x + ((a.x - p.x) / before) * q)} ${r(p.y + ((a.y - p.y) / before) * q)}Q${r(p.x)} ${r(p.y)} ${r(p.x + ((b.x - p.x) / after) * q)} ${r(p.y + ((b.y - p.y) / after) * q)}`;
  }).join("");
}

/** Straight segments; null values leave a gap */
export function linePath(points: (Point | null)[]): string {
  let d = "";
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? "L" : "M"}${r(p.x)} ${r(p.y)}`;
    pen = true;
  }
  return d;
}

/** Monotone cubic: smooth, but never overshoots – a curve that dips below zero between two points is a lie */
export function smoothPath(points: Point[]): string {
  const k = points.length;
  if (k < 3) return linePath(points);
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < k - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    m[i] = dx[i] === 0 ? 0 : (points[i + 1].y - points[i].y) / dx[i];
  }
  const t: number[] = [m[0]];
  for (let i = 1; i < k - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  t[k - 1] = m[k - 2];
  let d = `M${r(points[0].x)} ${r(points[0].y)}`;
  for (let i = 0; i < k - 1; i++) {
    const h = dx[i] / 3;
    d += `C${r(points[i].x + h)} ${r(points[i].y + t[i] * h)} ${r(points[i + 1].x - h)} ${r(points[i + 1].y - t[i + 1] * h)} ${r(points[i + 1].x)} ${r(points[i + 1].y)}`;
  }
  return d;
}

/** Closes a line down to the baseline for an area fill */
export const areaPath = (line: string, first: Point, last: Point, baseY: number) => (line ? `${line}L${r(last.x)} ${r(baseY)}L${r(first.x)} ${r(baseY)}Z` : "");

/** A band of changing width between two columns (Sankey) */
export function band(x0: number, top0: number, bottom0: number, x1: number, top1: number, bottom1: number): string {
  const mid = (x0 + x1) / 2;
  return `M${r(x0)} ${r(top0)}C${r(mid)} ${r(top0)} ${r(mid)} ${r(top1)} ${r(x1)} ${r(top1)}L${r(x1)} ${r(bottom1)}C${r(mid)} ${r(bottom1)} ${r(mid)} ${r(bottom0)} ${r(x0)} ${r(bottom0)}Z`;
}
