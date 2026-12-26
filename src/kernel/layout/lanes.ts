/*
 * Lanes for anything drawn like a git graph (checkpoints, prompt versions, commits, forking agents), and rows for
 * anything that overlaps on a time axis.
 */

export type LaneNode = { id: string; parentId?: string };

/**
 * A node's first child carries on in its lane; every later child starts a new one – the lowest lane that is free
 * from the fork to the end of the new branch, so short branches reuse space and lines never cross a busy lane.
 * Pass nodes in the order they happened.
 */
export function assignLanes(nodes: LaneNode[]): { lane: Map<string, number>; lanes: number } {
  const index = new Map(nodes.map((n, i) => [n.id, i]));
  const kids = new Map<string, string[]>();
  for (const n of nodes) if (n.parentId && index.has(n.parentId)) kids.set(n.parentId, [...(kids.get(n.parentId) ?? []), n.id]);
  const lane = new Map<string, number>();
  const busy: [number, number][][] = [];
  const claim = (from: number, to: number, start: number) => {
    for (let l = start; ; l++) {
      busy[l] ??= [];
      if (busy[l].every(([a, b]) => to < a || from > b)) {
        busy[l].push([from, to]);
        return l;
      }
    }
  };
  for (const n of nodes) {
    if (lane.has(n.id)) continue;
    // Follow first children to the end of this line, then give the whole line one lane
    const line: string[] = [];
    let cur: string | undefined = n.id;
    while (cur && !lane.has(cur) && !line.includes(cur)) {
      line.push(cur);
      cur = kids.get(cur)?.[0];
    }
    const forkAt = n.parentId !== undefined ? (index.get(n.parentId) ?? index.get(n.id)!) : index.get(n.id)!;
    const parentLane = n.parentId !== undefined ? (lane.get(n.parentId) ?? 0) : 0;
    const l = claim(forkAt, index.get(line[line.length - 1])!, n.parentId !== undefined && lane.has(n.parentId) ? parentLane + 1 : 0);
    for (const id of line) lane.set(id, l);
  }
  return { lane, lanes: busy.length };
}

/** Rows for intervals that may overlap (parallel calls in one agent's lane) – first free row wins */
export function packRows<T extends { start: number; end: number }>(items: T[], gap = 0): { row: Map<T, number>; rows: number } {
  const row = new Map<T, number>();
  const ends: number[] = [];
  for (const it of [...items].sort((a, b) => a.start - b.start || b.end - a.end)) {
    let r = ends.findIndex((e) => e + gap <= it.start);
    if (r < 0) r = ends.length;
    ends[r] = Math.max(it.end, it.start);
    row.set(it, r);
  }
  return { row, rows: ends.length };
}
