/* Columns joined by bands (Sankey): traffic by route, tokens by source, requests by outcome */

export type FlowLink = { from: string; to: string; value: number };
export type FlowNode = { id: string; column: number; y: number; height: number; value: number };
export type FlowBand = FlowLink & { y0: number; y1: number; thickness: number };

export function layoutFlow(columns: string[][], links: FlowLink[], height: number, { gap = 10, minNode = 2 }: { gap?: number; minNode?: number } = {}): { nodes: FlowNode[]; bands: FlowBand[]; scale: number } {
  const real = links.filter((l) => l.value > 0);
  const sum = (id: string, key: "from" | "to") => real.filter((l) => l[key] === id).reduce((s, l) => s + l.value, 0);
  const value = (id: string) => Math.max(sum(id, "from"), sum(id, "to"));
  // One scale for the whole diagram – otherwise a thick band could mean less than a thin one
  const scale = Math.min(...columns.map((c) => {
    const total = c.reduce((s, id) => s + value(id), 0);
    return total > 0 ? Math.max(0, height - gap * (c.length - 1)) / total : Infinity;
  }));
  const k = Number.isFinite(scale) ? scale : 0;
  const nodes: FlowNode[] = [];
  columns.forEach((c, column) => {
    const used = c.reduce((s, id) => s + Math.max(minNode, value(id) * k), 0) + gap * (c.length - 1);
    let y = Math.max(0, (height - used) / 2);
    for (const id of c) {
      const h = Math.max(minNode, value(id) * k);
      nodes.push({ id, column, y, height: h, value: value(id) });
      y += h + gap;
    }
  });
  const at = new Map(nodes.map((n) => [n.id, n]));
  const outAt = new Map(nodes.map((n) => [n.id, n.y]));
  const inAt = new Map(nodes.map((n) => [n.id, n.y]));
  // Bands leave and arrive in the order of the node at the other end, so they don't cross next to a card
  const bands = new Map<FlowLink, FlowBand>();
  const usable = real.filter((l) => at.has(l.from) && at.has(l.to));
  for (const l of [...usable].sort((a, b) => at.get(a.to)!.y - at.get(b.to)!.y)) {
    const t = l.value * k;
    bands.set(l, { ...l, thickness: t, y0: outAt.get(l.from)!, y1: 0 });
    outAt.set(l.from, outAt.get(l.from)! + t);
  }
  for (const l of [...usable].sort((a, b) => at.get(a.from)!.y - at.get(b.from)!.y)) {
    const b = bands.get(l)!;
    b.y1 = inAt.get(l.to)!;
    inAt.set(l.to, inAt.get(l.to)! + b.thickness);
  }
  return { nodes, bands: usable.map((l) => bands.get(l)!), scale: k };
}
