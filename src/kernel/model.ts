/*
 * One data model for every agent component in this kit.
 * A component takes a slice of a Run instead of inventing its own shape, so a tree, a waterfall and an inbox can
 * show the same run without three adapters.
 *
 * Time: `Run.startedAt` / `endedAt` are epoch ms. Everything inside a run (`start`, `end`, `at`) is ms from its start.
 * Money: US dollars as numbers. Tokens and cost on a span are that span's OWN – never pre-summed; use rollup().
 */

export type RunStatus = "queued" | "running" | "waiting" | "paused" | "done" | "failed" | "stopped" | "skipped";
export type SpanKind = "agent" | "llm" | "tool" | "human";
export type Risk = "low" | "medium" | "high";

export type Agent = {
  id: string;
  name: string;
  role?: string;
  model?: string;
  /** Any CSS color – otherwise the kit's agent palette in order (agentColor) */
  color?: string;
  /** Who started it – no parent means it leads the run */
  parentId?: string;
};

export type Span = {
  id: string;
  parentId?: string;
  agentId: string;
  kind: SpanKind;
  name: string;
  status: RunStatus;
  start: number;
  /** Left out while it runs */
  end?: number;
  detail?: string;
  model?: string;
  tokensIn?: number;
  tokensOut?: number;
  cost?: number;
  input?: unknown;
  output?: unknown;
  error?: string;
  /** 1 for the first try */
  attempt?: number;
  /** Spans that had to finish before this one could start */
  dependsOn?: string[];
};

export type Approval = {
  id: string;
  agentId: string;
  spanId?: string;
  title: string;
  detail?: string;
  risk: Risk;
  status: "pending" | "approved" | "denied" | "expired";
  at: number;
  expiresAt?: number;
  decidedAt?: number;
  /** What exactly will happen – files, recipients, amounts */
  preview?: { id: string; label: string; meta?: string }[];
};

export type Handoff = {
  id: string;
  from: string;
  to: string;
  at: number;
  task?: string;
  carried?: { id: string; label: string }[];
  /** What did not make it across – the reason to show a handoff at all */
  lost?: { id: string; label: string }[];
};

export type Checkpoint = { id: string; parentId?: string; title: string; at: number; status?: RunStatus; cost?: number; files?: string[] };

export type AgentMessage = { id: string; from: string; to: string; kind: "ask" | "reply" | "handoff" | "share" | "question"; text: string; at: number; replyTo?: string };

export type ContextPart = { id: string; kind: "system" | "tools" | "memory" | "files" | "chat" | "results"; label: string; tokens: number };

export type Run = {
  id: string;
  title: string;
  status: RunStatus;
  startedAt: number;
  endedAt?: number;
  agents: Agent[];
  spans: Span[];
  approvals?: Approval[];
  handoffs?: Handoff[];
  checkpoints?: Checkpoint[];
  messages?: AgentMessage[];
  context?: { limit: number; parts: ContextPart[] };
};

export type SpanNode = Span & { children: SpanNode[]; depth: number };

export const isLive = (s: RunStatus) => s === "running" || s === "waiting";
export const isOver = (s: RunStatus) => s === "done" || s === "failed" || s === "stopped" || s === "skipped";

/** The kit's agent palette in order; a person is always the ink color */
export const agentColor = (index: number) => `var(--ds-agent-${(index % 8) + 1})`;
export const kindColor: Record<SpanKind, string> = {
  agent: "var(--ds-kind-agent)",
  llm: "var(--ds-kind-llm)",
  tool: "var(--ds-kind-tool)",
  human: "var(--ds-kind-human)",
};

/**
 * Flat spans → nested nodes, children in start order. A span whose parent hasn't arrived yet is reported as an orphan
 * instead of becoming a second root, so a live stream never flashes a wrong tree. Parent loops are cut the same way.
 */
export function nestSpans(spans: Span[]): { roots: SpanNode[]; orphans: Span[] } {
  const nodes = new Map<string, SpanNode>();
  for (const s of spans) nodes.set(s.id, { ...s, children: [], depth: 0 });
  const roots: SpanNode[] = [];
  const orphans: Span[] = [];
  const reachesRoot = (s: Span) => {
    const seen = new Set<string>();
    let cur: Span | undefined = s;
    while (cur) {
      if (seen.has(cur.id)) return false;
      seen.add(cur.id);
      if (!cur.parentId) return true;
      cur = nodes.get(cur.parentId);
    }
    return false;
  };
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    const node = nodes.get(s.id)!;
    if (!s.parentId) roots.push(node);
    else if (reachesRoot(s)) nodes.get(s.parentId)!.children.push(node);
    else orphans.push(s);
  }
  const setDepth = (n: SpanNode, d: number) => {
    n.depth = d;
    for (const c of n.children) setDepth(c, d + 1);
  };
  for (const r of roots) setDepth(r, 0);
  return { roots, orphans };
}

/** Rows for a list or waterfall: depth-first, leaving out what sits under a folded id */
export function flatten(roots: SpanNode[], folded: ReadonlySet<string> = new Set()): SpanNode[] {
  const out: SpanNode[] = [];
  const walk = (n: SpanNode) => {
    out.push(n);
    if (!folded.has(n.id)) n.children.forEach(walk);
  };
  roots.forEach(walk);
  return out;
}

const num = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) ? n : 0);

/** A node's own cost and tokens plus everything under it */
export function rollup(node: SpanNode): { cost: number; tokens: number; spans: number } {
  let cost = num(node.cost);
  let tokens = num(node.tokensIn) + num(node.tokensOut);
  let spans = 1;
  for (const c of node.children) {
    const r = rollup(c);
    cost += r.cost;
    tokens += r.tokens;
    spans += r.spans;
  }
  return { cost, tokens, spans };
}

/** Where a span ends right now – a running one reaches to `now` */
export const spanEnd = (s: Pick<Span, "start" | "end">, now: number) => Math.max(s.start, s.end ?? now);

/** How long the run is right now, in ms from its start */
export function runLength(spans: Span[], now: number) {
  return spans.reduce((m, s) => Math.max(m, isLive(s.status) ? spanEnd(s, now) : (s.end ?? s.start)), 0);
}

/** One status for a branch: what needs a person wins, then failure, then work in progress */
export function branchStatus(node: SpanNode): RunStatus {
  const all: RunStatus[] = [];
  const walk = (n: SpanNode) => {
    all.push(n.status);
    n.children.forEach(walk);
  };
  walk(node);
  for (const s of ["waiting", "failed", "running", "paused", "queued"] as const) if (all.includes(s)) return s;
  return all.includes("done") ? "done" : (all[0] ?? "queued");
}

/** Everything a person has to act on, oldest first – the source of every "Needs you" count */
export function needsYou(run: Run): Approval[] {
  return (run.approvals ?? []).filter((a) => a.status === "pending").sort((a, b) => a.at - b.at);
}

/** Total length of possibly overlapping intervals – parallel work is not counted twice */
export function unionLength(intervals: [number, number][]): number {
  const sorted = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  let total = 0;
  let end = -Infinity;
  for (const [a, b] of sorted) {
    if (a > end) total += b - a;
    else if (b > end) total += b - end;
    end = Math.max(end, b);
  }
  return total;
}

/**
 * The chain of spans that decides when the run ends. Walks back from the span that finishes last, each time to the
 * dependency that finished last. Without dependsOn it uses the previous span of the same agent; an empty one says that it waited for nothing.
 */
export function criticalPath(spans: Span[], now = Infinity): string[] {
  const byId = new Map(spans.map((s) => [s.id, s]));
  const endOf = (s: Span) => spanEnd(s, Number.isFinite(now) ? now : s.start);
  const leaves = spans.filter((s) => s.kind !== "agent");
  if (!leaves.length) return [];
  let cur: Span | undefined = leaves.reduce((a, b) => (endOf(b) > endOf(a) ? b : a));
  const path: string[] = [];
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur.id);
    const here: Span = cur;
    const before: Span[] = here.dependsOn
      ? here.dependsOn.map((id) => byId.get(id)).filter((s): s is Span => !!s)
      : leaves.filter((s) => s.agentId === here.agentId && s.id !== here.id && endOf(s) <= here.start);
    cur = before.length ? before.reduce((a, b) => (endOf(b) > endOf(a) ? b : a)) : undefined;
  }
  return path;
}
