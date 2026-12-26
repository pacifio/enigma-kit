/* Squarified treemap: tiles as close to square as their areas allow, in the order given when `keepOrder` is set */

export type Rect = { x: number; y: number; width: number; height: number };

export function treemap<T>(items: T[], area: Rect, value: (t: T) => number, { gap = 2, keepOrder = false }: { gap?: number; keepOrder?: boolean } = {}): Map<T, Rect> {
  const out = new Map<T, Rect>();
  const live = items.filter((t) => value(t) > 0);
  const total = live.reduce((s, t) => s + value(t), 0);
  if (!live.length || area.width <= 0 || area.height <= 0) return out;
  const scale = (area.width * area.height) / total;
  const queue = keepOrder ? live : [...live].sort((a, b) => value(b) - value(a));
  let { x, y, width, height } = area;

  const worst = (row: T[], side: number) => {
    const sum = row.reduce((s, t) => s + value(t) * scale, 0);
    let w = 0;
    for (const t of row) {
      const a = value(t) * scale;
      w = Math.max(w, (side * side * a) / (sum * sum), (sum * sum) / (side * side * a));
    }
    return w;
  };
  const flush = (row: T[]) => {
    const sum = row.reduce((s, t) => s + value(t) * scale, 0);
    const wide = width >= height;
    const side = wide ? height : width;
    const thick = sum / side;
    let at = 0;
    for (const t of row) {
      const len = (value(t) * scale) / thick;
      const rect = wide ? { x, y: y + at, width: thick, height: len } : { x: x + at, y, width: len, height: thick };
      // The gap is taken from inside each tile, so areas stay comparable
      out.set(t, { x: rect.x + gap / 2, y: rect.y + gap / 2, width: Math.max(0, rect.width - gap), height: Math.max(0, rect.height - gap) });
      at += len;
    }
    if (wide) {
      x += thick;
      width -= thick;
    } else {
      y += thick;
      height -= thick;
    }
  };
  let row: T[] = [];
  for (const t of queue) {
    const side = Math.min(width, height);
    if (row.length && worst([...row, t], side) > worst(row, side)) {
      flush(row);
      row = [];
    }
    row.push(t);
  }
  if (row.length) flush(row);
  return out;
}
