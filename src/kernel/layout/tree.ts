/*
 * Tidy tree: parents centered over their children, subtrees packed as close as their outlines allow.
 * Sizes may differ per node – give the measured card sizes. Works top-down or left-to-right.
 */

export type TreeInput<T> = { id: string; children?: TreeInput<T>[]; data?: T };
export type Size = { width: number; height: number };
export type Placed = { id: string; x: number; y: number; width: number; height: number; depth: number; parent?: string };

export function layoutTree<T>(
  root: TreeInput<T>,
  { size, gapX = 16, gapY = 40, direction = "down" }: { size: (id: string, depth: number) => Size; gapX?: number; gapY?: number; direction?: "down" | "right" },
): { nodes: Placed[]; width: number; height: number } {
  // Work along "breadth" (siblings) and "depth" (levels), then map to x/y at the end
  type Node = { id: string; depth: number; b: number; d: number; kids: Node[]; pos: number; parent?: string };
  const levels: number[] = [];
  const build = (n: TreeInput<T>, depth: number, parent?: string): Node => {
    const s = size(n.id, depth);
    const b = direction === "down" ? s.width : s.height;
    const d = direction === "down" ? s.height : s.width;
    levels[depth] = Math.max(levels[depth] ?? 0, d);
    return { id: n.id, depth, b, d, pos: 0, parent, kids: (n.children ?? []).map((c) => build(c, depth + 1, n.id)) };
  };
  const top = build(root, 0);
  const between = direction === "down" ? gapX : gapY;
  const levelGap = direction === "down" ? gapY : gapX;

  // Per level: how far the subtree reaches left and right of its root's center
  type Outline = { min: number[]; max: number[] };
  const place = (n: Node): Outline => {
    const outlines = n.kids.map(place);
    const merged: Outline = { min: [], max: [] };
    const centers: number[] = [];
    outlines.forEach((o, i) => {
      let shift = 0;
      if (i > 0) {
        shift = -Infinity;
        for (let l = 0; l < o.min.length && l < merged.max.length; l++) shift = Math.max(shift, merged.max[l] - o.min[l] + between);
      }
      centers[i] = shift;
      o.min.forEach((v, l) => {
        merged.min[l] = Math.min(merged.min[l] ?? Infinity, v + shift);
        merged.max[l] = Math.max(merged.max[l] ?? -Infinity, o.max[l] + shift);
      });
    });
    const mid = centers.length ? (centers[0] + centers[centers.length - 1]) / 2 : 0;
    n.kids.forEach((k, i) => (k.pos = centers[i] - mid));
    return { min: [-n.b / 2, ...merged.min.map((v) => v - mid)], max: [n.b / 2, ...merged.max.map((v) => v - mid)] };
  };
  const outline = place(top);

  const offset = -Math.min(...outline.min);
  const starts: number[] = [];
  levels.reduce((at, h, i) => ((starts[i] = at), at + h + levelGap), 0);
  const nodes: Placed[] = [];
  const emit = (n: Node, center: number) => {
    const b = center - n.b / 2;
    const d = starts[n.depth];
    nodes.push({
      id: n.id, depth: n.depth, parent: n.parent,
      x: direction === "down" ? b : d, y: direction === "down" ? d : b,
      width: direction === "down" ? n.b : n.d, height: direction === "down" ? n.d : n.b,
    });
    n.kids.forEach((k) => emit(k, center + k.pos));
  };
  emit(top, offset);
  const breadth = offset + Math.max(...outline.max);
  const depth = starts[levels.length - 1] + levels[levels.length - 1];
  return { nodes, width: direction === "down" ? breadth : depth, height: direction === "down" ? depth : breadth };
}
