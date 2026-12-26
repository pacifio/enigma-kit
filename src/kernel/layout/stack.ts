/* A deck of cards: toasts, approvals, issues. Closed the others peek out behind the front one, open they stand in a row */


export type StackPlace = {
  /** 0 is in front. Never more than `visible` */
  depth: number;
  /** How far away from the front card's edge, in px. Up for a stack at the bottom, down for one at the top */
  y: number;
  scale: number;
  height: number;
  /** Behind the last card that peeks out */
  hidden: boolean;
};

/**
 * Where every card of a deck stands, the front one first. Closed, the others are cut to the front card's height and
 * peek out behind it, each a little smaller; scale from the edge that peeks out. Open, they stand in a row.
 */
export function stackPlaces(heights: readonly number[], { open = false, visible = 3, peek = 12, gap = 10, shrink = 0.05 }: { open?: boolean; visible?: number; peek?: number; gap?: number; shrink?: number } = {}): { places: StackPlace[]; height: number } {
  let end = 0;
  const front = heights[0] ?? 0;
  const places = heights.map((own, i): StackPlace => {
    const hidden = i >= visible;
    const depth = Math.min(i, visible - 1);
    if (!open) return { depth: i ? Math.min(i, visible) : 0, y: depth * peek, scale: 1 - depth * shrink, height: front, hidden };
    const y = i ? end + gap : 0;
    if (!hidden) end = y + own;
    return { depth: Math.min(i, visible), y, scale: 1, height: own, hidden };
  });
  return { places, height: open ? end : heights.length ? front + (Math.min(heights.length, visible) - 1) * peek : 0 };
}
