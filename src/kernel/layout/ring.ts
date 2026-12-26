/* Slots around a center: an agent in the middle, its tools or memories on a ring */

export function ring(count: number, { rx, ry = rx, from = -90, to = 270 }: { rx: number; ry?: number; from?: number; to?: number }): { x: number; y: number; angle: number }[] {
  if (count <= 0) return [];
  const full = Math.abs(to - from) >= 360;
  const step = count === 1 ? 0 : (to - from) / (full ? count : count - 1);
  const start = count === 1 && !full ? (from + to) / 2 : from;
  return Array.from({ length: count }, (_, i) => {
    const angle = start + step * i;
    const a = (angle * Math.PI) / 180;
    return { x: Math.cos(a) * rx, y: Math.sin(a) * ry, angle };
  });
}
