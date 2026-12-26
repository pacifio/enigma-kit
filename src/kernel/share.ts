/**
 * Splits a fixed number of slots (cells, ticks, bars) by value. Largest remainder, so the counts always add up to
 * `slots`, and everything above zero gets at least one – a part that exists must never be invisible.
 */
export function allot(values: number[], slots: number): number[] {
  const v = values.map((x) => (Number.isFinite(x) && x > 0 ? x : 0));
  const total = v.reduce((a, b) => a + b, 0);
  const n = Math.max(0, Math.floor(slots));
  if (!total || !n) return v.map(() => 0);
  const order = v.map((_, i) => i).filter((i) => v[i] > 0);
  if (order.length >= n) {
    // More parts than slots: the largest ones get them
    const top = new Set([...order].sort((a, b) => v[b] - v[a] || a - b).slice(0, n));
    return v.map((_, i) => (top.has(i) ? 1 : 0));
  }
  const exact = v.map((x) => (x / total) * n);
  const out = exact.map((x) => (x > 0 ? Math.max(1, Math.floor(x)) : 0));
  let left = n - out.reduce((a, b) => a + b, 0);
  for (const i of order.filter((i) => exact[i] >= 1).sort((a, b) => (exact[b] % 1) - (exact[a] % 1) || a - b)) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  // The guaranteed ones took too many: the largest parts can spare them
  while (left < 0) {
    const i = order.reduce((a, b) => (out[b] > out[a] ? b : a));
    out[i]--;
    left++;
  }
  return out;
}

// The first five are easy to tell apart. Cyan and indigo sit close to blue, so they come last
const COLORS = ["var(--ds-blue)", "var(--ds-pink)", "var(--ds-teal)", "var(--ds-amber)", "var(--ds-purple)", "var(--ds-indigo)", "var(--ds-cyan)"];
const FAR = 5;

/**
 * Colors by id: once given, a color is never taken back. A new id gets the one its letters point to, or the next that
 * nobody in sight has – so it doesn't depend on rank, and is mostly the same on the next visit.
 */
export function keepColors(known: Map<string, string>, ids: string[]): Map<string, string> {
  const taken = new Set(ids.map((id) => known.get(id)));
  for (const id of ids.filter((i) => !known.has(i)).sort()) {
    let at = 0;
    for (const c of id) at = (at * 31 + c.charCodeAt(0)) >>> 0;
    const color = [...COLORS.slice(0, FAR).map((_, i) => COLORS[(at + i) % FAR]), ...COLORS.slice(FAR)].find((c) => !taken.has(c)) ?? COLORS[at % COLORS.length];
    known.set(id, color);
    taken.add(color);
  }
  return known;
}
