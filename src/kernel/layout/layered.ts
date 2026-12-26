/*
 * Layered layout for directed graphs: workflows, state machines, routers, data-flow diagrams.
 * Ranks by longest path, orders each rank to reduce crossings, centers ranks. Edges that point back to an earlier
 * rank (retries, loops) are reported separately, so they can be drawn over or under the row instead of through it.
 */

export type GraphEdge = { from: string; to: string; id?: string };
export type LayeredNode = { id: string; x: number; y: number; width: number; height: number; rank: number; order: number };

export function layoutLayers(
  ids: string[],
  edges: GraphEdge[],
  { size, gapX = 48, gapY = 20, direction = "right" }: { size: (id: string) => { width: number; height: number }; gapX?: number; gapY?: number; direction?: "right" | "down" },
): { nodes: LayeredNode[]; back: GraphEdge[]; width: number; height: number } {
  const known = new Set(ids);
  const real = edges.filter((e) => known.has(e.from) && known.has(e.to));
  const out = new Map<string, GraphEdge[]>(ids.map((id) => [id, []]));
  for (const e of real) out.get(e.from)!.push(e);

  // Depth-first: an edge to a node still on the stack closes a loop
  const back = new Set<GraphEdge>();
  const state = new Map<string, 1 | 2>();
  const visit = (id: string) => {
    state.set(id, 1);
    for (const e of out.get(id)!) {
      if (state.get(e.to) === 1) back.add(e);
      else if (!state.has(e.to)) visit(e.to);
    }
    state.set(id, 2);
  };
  const hasIncoming = new Set(real.filter((e) => e.from !== e.to).map((e) => e.to));
  for (const id of [...ids.filter((i) => !hasIncoming.has(i)), ...ids]) if (!state.has(id)) visit(id);

  const forward = real.filter((e) => !back.has(e));
  const rank = new Map<string, number>(ids.map((id) => [id, 0]));
  // Longest path; at most |ids| rounds because forward edges have no loops
  for (let round = 0; round < ids.length; round++) {
    let moved = false;
    for (const e of forward) {
      const want = rank.get(e.from)! + 1;
      if (want > rank.get(e.to)!) {
        rank.set(e.to, want);
        moved = true;
      }
    }
    if (!moved) break;
  }

  const ranks: string[][] = [];
  for (const id of ids) (ranks[rank.get(id)!] ??= []).push(id);
  for (let i = 0; i < ranks.length; i++) ranks[i] ??= [];
  const index = () => new Map(ranks.flatMap((r) => r.map((id, i) => [id, i] as const)));
  for (let sweep = 0; sweep < 4; sweep++) {
    const down = sweep % 2 === 0;
    const order = down ? ranks.map((_, i) => i).slice(1) : ranks.map((_, i) => i).slice(0, -1).reverse();
    for (const i of order) {
      const at = index();
      const center = (id: string) => {
        const near = forward.filter((e) => (down ? e.to === id : e.from === id)).map((e) => at.get(down ? e.from : e.to)!);
        return near.length ? near.reduce((a, b) => a + b, 0) / near.length : at.get(id)!;
      };
      const keyed = ranks[i].map((id, k) => ({ id, k, c: center(id) }));
      ranks[i] = keyed.sort((a, b) => a.c - b.c || a.k - b.k).map((n) => n.id);
    }
  }

  const across = (id: string) => (direction === "right" ? size(id).height : size(id).width);
  const along = (id: string) => (direction === "right" ? size(id).width : size(id).height);
  const gapAcross = direction === "right" ? gapY : gapX;
  const gapAlong = direction === "right" ? gapX : gapY;
  const lengths = ranks.map((r) => r.reduce((s, id) => s + across(id), 0) + gapAcross * Math.max(0, r.length - 1));
  const breadth = Math.max(0, ...lengths);
  const nodes: LayeredNode[] = [];
  let at = 0;
  ranks.forEach((r, i) => {
    const thick = Math.max(0, ...r.map(along));
    let pos = (breadth - lengths[i]) / 2;
    r.forEach((id, k) => {
      const s = size(id);
      const mid = at + (thick - along(id)) / 2;
      nodes.push({ id, rank: i, order: k, width: s.width, height: s.height, x: direction === "right" ? mid : pos, y: direction === "right" ? pos : mid });
      pos += across(id) + gapAcross;
    });
    at += thick + gapAlong;
  });
  const total = Math.max(0, at - gapAlong);
  return { nodes, back: [...back], width: direction === "right" ? total : breadth, height: direction === "right" ? breadth : total };
}

/**
 * Moves the cards of a row under what they are joined to, without changing their order. `want` is where each middle
 * would like to be; those that would overlap share the difference.
 */
export function spreadRow(want: number[], widths: number[], gap: number): number[] {
  const offsets: number[] = [];
  widths.forEach((w, i) => offsets.push(i ? offsets[i - 1] + widths[i - 1] / 2 + gap + w / 2 : 0));
  const groups: { sum: number; n: number }[] = [];
  want.forEach((w, i) => {
    groups.push({ sum: w - offsets[i], n: 1 });
    while (groups.length > 1 && groups.at(-2)!.sum / groups.at(-2)!.n > groups.at(-1)!.sum / groups.at(-1)!.n) {
      const last = groups.pop()!;
      groups.at(-1)!.sum += last.sum;
      groups.at(-1)!.n += last.n;
    }
  });
  const base = groups.flatMap((g) => Array<number>(g.n).fill(g.sum / g.n));
  return base.map((b, i) => b + offsets[i]);
}

/** A line that leaves a row at `a` and goes down at each of `ends` */
export type TrackRun = { from: string; a: number; ends: number[] };
/**
 * Which horizontals between two rows share a height. Two lines lie on top of each other only where they lead to the
 * same card; a line that comes down where another one goes down gets out of its way first.
 */
export function trackRows(runs: TrackRun[]): { row: Map<string, number>; rows: number } {
  const span = (r: TrackRun) => [Math.min(r.a, ...r.ends), Math.max(r.a, ...r.ends)];
  const near = (a: number, b: number) => Math.abs(a - b) < 8;
  const bent = runs.filter((r) => span(r)[1] - span(r)[0] > 0.5);
  // r starts right above where o ends: its horizontal has to be higher, or both would run down the same line
  const above = new Map(bent.map((o) => [o.from, bent.filter((r) => r !== o && o.ends.some((e) => near(e, r.a)) && !r.ends.some((e) => near(e, r.a))).map((r) => r.from)]));
  const row = new Map<string, number>();
  const rows: TrackRun[][] = [];
  const open = [...bent].sort((x, y) => span(x)[0] - span(y)[0]);
  while (open.length) {
    const i = Math.max(0, open.findIndex((r) => above.get(r.from)!.every((id) => row.has(id))));
    const [r] = open.splice(i, 1);
    const [from, to] = span(r);
    let at = Math.max(-1, ...above.get(r.from)!.map((id) => row.get(id) ?? -1)) + 1;
    while (rows[at]?.some((o) => { const [f, t] = span(o); return f < to - 0.5 && from < t - 0.5; })) at++;
    (rows[at] ??= []).push(r);
    row.set(r.from, at);
  }
  return { row, rows: rows.length };
}
