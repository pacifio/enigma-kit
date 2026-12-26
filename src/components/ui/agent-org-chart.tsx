"use client";

import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { agentColor, AgentMark, Announce, bent, Chevron, cx, DIAGRAM_FROM, DiagramHead, layoutTree, LEVEL_GAP, listed, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, NodeDetails, NodeMeta, NodeMore, plural, StatusTag, Style, toggled, treeStep, useAction, useControllable, useGlide, useNodeBoxes, useSize, Wire, WireLayer, type Agent, type Box, type Fact, type Point, type RunStatus, type TreeInput } from "@/kernel";
import { handoffRoute } from "./agent-crew";
import { Avatar } from "./avatar-clean";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Org Chart – people and the agents they own, in one tree. What an agent can't decide climbs to the nearest
 * person above it and is answered on that person's card.
 * Built for this kit from specs/components/agent-org-chart.md.
 *
 * Side by side, every agent would need a column and no chart would fit. So only people stand next to each other; the
 * agents of one person hang under them, one below the other. When even the people are too wide, whole branches fold,
 * the ones without a request first. An agent nobody owns is in no branch: it stands below, and says so.
 */

export type OrgMember = Agent & {
  kind: "person" | "agent";
  /** A photo of a person. Without one it is their initials */
  avatar?: string;
  /** Of an agent. Leave it out for one that rests */
  status?: RunStatus;
  /** What an agent does right now, in a few words */
  task?: string;
  tools?: string[];
};
/** Something an agent can't decide */
export type OrgEscalation = {
  id: string;
  /** The agent that asks */
  from: string;
  /** The person who decides. By default the nearest one above the agent */
  to?: string;
  /** The question: "Refund $240?" */
  title: string;
  detail?: string;
};

export type AgentOrgChartProps = {
  /** Flat, joined by parentId: whom a person reports to, who owns an agent, or the agent it runs under */
  members: OrgMember[];
  /** Open ones, oldest first. Each new id runs a light up to the person; the ones there from the start don't */
  escalations?: OrgEscalation[];
  /** Shows Approve and Deny on the person's card. Return a promise and the button waits for it */
  onAnswer?: (escalation: OrgEscalation, answer: "approved" | "denied") => void | Promise<unknown>;
  /** The member whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Branches folded by hand. More are folded while there is no room for them, and those aren't reported */
  folded?: string[];
  defaultFolded?: string[];
  onFoldedChange?: (ids: string[]) => void;
  /** This many agents, and people, show under one member. Whoever asks for something or failed is always among them */
  limit?: number;
  title?: string;
  loading?: boolean;
  className?: string;
};

export type OrgNode = { member: OrgMember; kids: OrgNode[] };
type Row = { id: string; parentId?: string; depth: number; member?: OrgMember; node?: OrgNode; /** How many a "more" stands for */ more?: number; people?: boolean };

/**
 * Everyone with a person at the top, agents before people under each. `loose` are the agents without a person above
 * them. A circle of people is cut at the first of them, or none would show.
 */
export function orgTree(members: OrgMember[]): { roots: OrgNode[]; loose: OrgMember[] } {
  const byId = new Map(members.map((m) => [m.id, m]));
  const under = new Map<string, OrgMember[]>();
  const free: OrgMember[] = [];
  for (const m of members) {
    let up = m.parentId ? byId.get(m.parentId) : undefined;
    // A person reports to a person, also when the data has an agent in between
    for (const past = new Set([m.id]); m.kind === "person" && up?.kind === "agent"; up = up.parentId ? byId.get(up.parentId) : undefined) {
      if (past.has(up.id)) { up = undefined; break; }
      past.add(up.id);
    }
    if (up && up !== m) under.set(up.id, [...(under.get(up.id) ?? []), m]);
    else free.push(m);
  }
  const seen = new Set<string>();
  const build = (member: OrgMember): OrgNode => {
    seen.add(member.id);
    const kids = under.get(member.id) ?? [];
    return { member, kids: [...kids.filter((k) => k.kind === "agent"), ...kids.filter((k) => k.kind === "person")].filter((k) => !seen.has(k.id)).map(build) };
  };
  const roots = free.filter((m) => m.kind === "person").map(build);
  for (const m of members) if (m.kind === "person" && !seen.has(m.id)) roots.push(build(m));
  return { roots, loose: members.filter((m) => !seen.has(m.id)) };
}

/** The nearest person above someone. None for the top, and for an agent nobody owns */
export function ownerOf(members: OrgMember[], id: string): OrgMember | undefined {
  const byId = new Map(members.map((m) => [m.id, m]));
  const past = new Set([id]);
  for (let at = byId.get(id)?.parentId; at && !past.has(at); at = byId.get(at)?.parentId) {
    past.add(at);
    if (byId.get(at)?.kind === "person") return byId.get(at);
  }
  return undefined;
}

const everyone = (n: OrgNode): OrgNode[] => [n, ...n.kids.flatMap(everyone)];

/** What shows, in reading order */
function rowsOf(roots: OrgNode[], folded: ReadonlySet<string>, limit: number, whole: readonly string[], must: ReadonlySet<string>): Row[] {
  const out: Row[] = [];
  const walk = (node: OrgNode, depth: number, parentId?: string) => {
    const { id } = node.member;
    out.push({ id, parentId, depth, member: node.member, node });
    if (folded.has(id)) return;
    for (const kind of ["agent", "person"] as const) {
      const kids = node.kids.filter((k) => k.member.kind === kind);
      const key = `more ${kind} ${id}`;
      const few = whole.includes(key) || kids.length <= limit + 1 ? kids : kids.filter((k, i) => i < limit || everyone(k).some((n) => must.has(n.member.id)));
      few.forEach((k) => walk(k, depth + 1, id));
      if (few.length < kids.length) out.push({ id: key, parentId: id, depth: depth + 1, more: kids.length - few.length, people: kind === "person" });
    }
  };
  roots.forEach((r) => walk(r, 0));
  return out;
}

const COLUMN = NODE_WIDTH + NODE_INDENT;
/** Between two cards that hang under the same person */
const STEP = 8;
/** Deeper than this, sub-agents stop moving to the side */
const DEEP = 3;
/** Rows a list shows before quiet branches fold in it */
const LONG = 24;

/** Places for the tree, and for each card the way from the one above it */
function placeRows(rows: Row[], heightOf: (id: string) => number): { at: Map<string, Box>; ways: Map<string, Point[]>; width: number; height: number } {
  const at = new Map<string, Box>();
  const ways = new Map<string, Point[]>();
  const person = (r: Row) => r.member?.kind === "person" || !!r.people;
  const under = (id: string, people: boolean) => rows.filter((r) => r.parentId === id && person(r) === people);
  const deep = Math.max(0, ...rows.filter(person).map((r) => r.depth));
  // Nothing may slide under a person's agents, so such a column is as deep as the whole tree
  const fill = (id: string, depth: number): TreeInput<never>[] => (depth < deep ? [{ id: `${id} ·`, children: fill(`${id} ·`, depth + 1) }] : []);
  const input = (r: Row): TreeInput<never> => {
    const people = under(r.id, true);
    const own = people.length && under(r.id, false).length ? [{ id: `hang ${r.id}`, children: fill(`hang ${r.id}`, r.depth + 1) }] : [];
    return { id: r.id, children: people.length ? [...own, ...people.map(input)] : under(r.id, false).length ? fill(r.id, r.depth) : [] };
  };
  // People of one level stand on one line, below the highest card of the level above
  const tops = [0];
  for (let d = 0; d < deep; d++) tops.push(tops[d] + LEVEL_GAP.down + Math.max(...rows.filter((r) => person(r) && r.depth === d).map((r) => heightOf(r.id))));
  let bottom = 0;
  const put = (id: string, box: Box) => {
    at.set(id, box);
    bottom = Math.max(bottom, box.y + box.height);
    return box;
  };
  /** The agents of `r` from `top` down. `from`: the way from its card to their rail */
  const hang = (r: Row, x: number, top: number, from: Point[]) => {
    let y = top;
    const walk = (parent: Row, level: number, start: Point[]) => {
      for (const k of under(parent.id, false)) {
        const left = x + NODE_INDENT * Math.min(level, DEEP);
        const box = put(k.id, { x: left, y, width: x + COLUMN - left, height: heightOf(k.id) });
        const rail = start[start.length - 1].x;
        ways.set(k.id, [...start, { x: rail, y: y + box.height / 2 }, { x: left, y: y + box.height / 2 }]);
        y += box.height + STEP;
        walk(k, level + 1, [{ x: left + NODE_INDENT / 2, y: box.y + box.height }]);
      }
    };
    walk(r, 1, from);
  };
  let width = 0;
  for (const top of rows.filter((r) => r.depth === 0)) {
    const tree = layoutTree(input(top), { size: () => ({ width: COLUMN, height: 0 }), gapX: NODE_GAP, gapY: 0 });
    const xOf = new Map(tree.nodes.map((n) => [n.id, n.x + width]));
    const walk = (r: Row) => {
      const box = put(r.id, { x: xOf.get(r.id)!, y: tops[r.depth], width: COLUMN, height: heightOf(r.id) });
      const end = { x: box.x + COLUMN / 2, y: box.y + box.height };
      const people = under(r.id, true);
      if (!people.length) return hang(r, box.x, end.y + STEP, [{ x: box.x + NODE_INDENT / 2, y: end.y }]);
      const next = tops[r.depth + 1];
      const turn = { x: end.x, y: next - LEVEL_GAP.down / 2 };
      const side = xOf.get(`hang ${r.id}`);
      if (side !== undefined) hang(r, side, next, [end, turn, { x: side + NODE_INDENT / 2, y: turn.y }]);
      for (const p of people) {
        const middle = xOf.get(p.id)! + COLUMN / 2;
        walk(p);
        ways.set(p.id, Math.abs(middle - end.x) < 1 ? [end, { x: middle, y: next }] : [end, turn, { x: middle, y: turn.y }, { x: middle, y: next }]);
      }
    };
    walk(top);
    width += tree.width + NODE_GAP * 2;
  }
  return { at, ways, width: Math.max(0, width - NODE_GAP * 2), height: bottom };
}

const BONES: OrgMember[] = [["top", undefined], ["a", "top"], ["b", "top"], ["a1", "a"], ["a2", "a"], ["b1", "b"]].map(([id, parentId]) => ({ id: `bone-${id}`, kind: id!.length === 2 ? "agent" : "person", name: "", parentId: parentId && `bone-${parentId}` }));

export function AgentOrgChart({ members: given, escalations = [], onAnswer, open: openProp, defaultOpen = null, onOpenChange, folded: foldedProp, defaultFolded = [], onFoldedChange, limit = 6, title = "Team", loading, className }: AgentOrgChartProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [byHand, setByHand] = useControllable<string[]>(foldedProp, defaultFolded, onFoldedChange);
  // The branch opened last stays open when there isn't room for all
  const [kept, setKept] = useState<string | null>(null);
  const [whole, setWhole] = useState<string[]>([]);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [answered, setAnswered] = useState<string[]>([]);
  const [early] = useState(() => new Set(escalations.map((e) => e.id)));

  const bones = !!loading && !given.length;
  const members = bones ? BONES : given;
  const { roots, loose } = useMemo(() => orgTree(members), [members]);
  const nameOf = (id?: string) => members.find((m) => m.id === id)?.name ?? id ?? "";

  /* ---- Requests: on the card of the person who decides, or of the agent when there is nobody ---- */
  const known = new Set(members.map((m) => m.id));
  const asks = escalations.filter((e) => !answered.includes(e.id) && known.has(e.from)).map((e) => {
    const to = e.to && known.has(e.to) ? e.to : ownerOf(members, e.from)?.id;
    return { ...e, at: to ?? e.from, route: to ? handoffRoute(members, e.from, to) : [] };
  });
  const asking = new Set(asks.map((e) => e.from));
  const must = new Set(asks.flatMap((e) => [e.from, e.at]));

  /* ---- What fits: branches of people fold until it does ---- */
  const mustKey = [...must].join("\n");
  const fit = useMemo(() => {
    const lineage = new Set<string>();
    for (let at = kept ?? undefined; at && !lineage.has(at); at = members.find((m) => m.id === at)?.parentId) lineage.add(at);
    const wants = new Set(mustKey.split("\n"));
    // A cut column never hides who failed either
    const shown = new Set([...wants, ...members.filter((m) => m.status === "failed").map((m) => m.id)]);
    const loud = (r: Row) => everyone(r.node!).slice(1).some((n) => wants.has(n.member.id));
    /** Folds the innermost branches one by one, the quiet and the last ones first, until it is `ok` or none is left */
    const until = (ok: (rows: Row[]) => boolean, counts: (r: Row) => boolean) => {
      for (const folds = new Set(byHand); ; ) {
        const rows = rowsOf(roots, folds, limit, whole, shown);
        const can = rows.filter((r) => !!r.parentId && !folds.has(r.id) && !lineage.has(r.id) && counts(r));
        const last = can.filter((r) => !can.some((k) => k.parentId === r.id)).sort((a, b) => Number(loud(a)) - Number(loud(b)) || b.depth - a.depth || rows.indexOf(b) - rows.indexOf(a))[0];
        if (ok(rows) || !last) return { rows, folds, ok: ok(rows) };
        folds.add(last.id);
      }
    };
    // Only people make it wider. In a list everybody makes it longer, but a request is never folded away
    const tree = width >= DIAGRAM_FROM && until((rows) => placeRows(rows, () => 0).width <= width, (r) => !!r.node?.kids.some((k) => k.member.kind === "person"));
    return tree && tree.ok ? { ...tree, wide: true } : { ...until((rows) => rows.length <= LONG, (r) => !!r.node?.kids.length && r.member?.kind === "person" && !loud(r)), wide: false };
  }, [roots, members, byHand, kept, limit, whole, width, mustKey]);
  const { rows, folds, wide } = fit;
  const [measured] = useNodeBoxes(canvas, `${wide}|${rows.map((r) => r.id).join("\n")}|${loose.length}`);
  const layout = useMemo(() => (wide ? placeRows(rows, (id) => measured.get(id)?.height || (id.startsWith("more ") ? 28 : 58)) : null), [rows, wide, measured]);
  useGlide(canvas, { enabled: wide && measured.size > 0 });

  /* ---- Wires: the way of a request, and the chain above the card under the pointer ---- */
  const visible = new Set(rows.map((r) => r.id));
  const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));
  const chain = new Set<string>();
  for (let at = over ?? undefined; at && !chain.has(at) && visible.has(at); at = parentOf.get(at)) chain.add(at);
  const seen = (route: string[]) => route.filter((id) => visible.has(id));
  // A wire is named by its lower end
  const steps = (route: string[]) => seen(route).slice(1).map((id, i) => ({ up: parentOf.get(seen(route)[i]) === id, wire: parentOf.get(seen(route)[i]) === id ? seen(route)[i] : id }));
  const climbed = new Set(asks.flatMap((e) => steps(e.route).map((s) => s.wire)));
  const rank = (id: string) => (chain.has(id) && over ? 2 : climbed.has(id) ? 1 : 0);
  const lightOf = (route: string[]) => {
    const points = steps(route).flatMap((s) => { const way = layout?.ways.get(s.wire) ?? []; return s.up ? [...way].reverse() : way; });
    return points.length > 1 ? bent(points) : null;
  };

  /* ---- Answering ---- */
  const card = (id: string | null) => (id ? root.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) : null) ?? null;
  const answeredAt = useRef<string | null>(null);
  const { busy, error, run } = useAction<string>(root, { get current() { return card(answeredAt.current); } });
  const answer = (e: MouseEvent, ask: (typeof asks)[number], how: "approved" | "denied") => {
    // The next request takes this one's place: the second half of a double click must not answer it
    if (e.detail > 1) return;
    answeredAt.current = ask.at;
    const original = escalations.find((x) => x.id === ask.id)!;
    void run(`${ask.id} ${how}`, () => onAnswer!(original, how), { fallback: "The answer didn't go through. The request is still open.", done: () => setAnswered((a) => [...a, ask.id]) });
  };

  /* ---- By hand ---- */
  const fold = (id: string) => {
    if (folds.has(id)) {
      setKept(id);
      setByHand((f) => f.filter((x) => x !== id));
    } else setByHand((f) => toggled(f, id));
  };
  const showMore = (r: Row) => {
    setWhole((w) => [...w, r.id]);
    // The button goes away with its press: on to the card above it, which stays
    card(r.parentId ?? null)?.focus();
  };
  const order = [...rows.map((r) => ({ id: r.id, parentId: r.parentId })), ...loose.map((m) => ({ id: m.id, parentId: undefined }))];
  const treeStop = rows.some((r) => r.id === focused) ? focused : rows[0]?.id;
  const looseStop = loose.some((m) => m.id === focused) ? focused : loose[0]?.id;
  function onKeyDown(e: KeyboardEvent, id: string, row?: Row) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if ((e.key === "Enter" || e.key === " ") && !row?.more) {
      e.preventDefault();
      setOpen(openId === id ? null : id);
      return;
    }
    const kids = !!row?.node?.kids.length;
    if (kids && ((e.key === "ArrowRight" && folds.has(id)) || (e.key === "ArrowLeft" && !folds.has(id)))) {
      e.preventDefault();
      fold(id);
      return;
    }
    const list = row ? order.slice(0, rows.length) : order.slice(rows.length);
    const to = treeStep(e.key, id, list);
    if (/^(Arrow|Home$|End$)/.test(e.key)) e.preventDefault();
    if (to) card(to)?.focus();
  }

  const facts = (m: OrgMember): Fact[] => {
    const owner = ownerOf(members, m.id);
    const direct = members.filter((k) => k.parentId === m.id);
    const agents = direct.filter((k) => k.kind === "agent");
    const people = direct.filter((k) => k.kind === "person");
    const up = members.find((k) => k.id === m.parentId);
    return [
      ...(m.kind === "agent" ? [{ label: "Owner", value: owner?.name ?? "Nobody" }] : owner ? [{ label: "Reports to", value: owner.name }] : []),
      ...(m.kind === "agent" && up?.kind === "agent" ? [{ label: "Runs under", value: up.name }] : []),
      ...(m.model ? [{ label: "Model", value: m.model }] : []),
      ...(m.kind === "agent" && m.task && m.role ? [{ label: "Role", value: m.role }] : []),
      ...(people.length ? [{ label: "Leads", value: listed(people.map((k) => k.name)) }] : []),
      ...(agents.length ? [{ label: m.kind === "agent" ? "Sub-agents" : "Owns", value: listed(agents.map((k) => k.name)) }] : []),
      ...(m.tools?.length ? [{ label: "Tools", value: <span className="ds-org__tools">{m.tools.map((t) => <Badge key={t}>{t}</Badge>)}</span> }] : []),
    ];
  };
  const statusOf = (m: OrgMember): RunStatus | undefined => (m.kind === "person" ? undefined : asking.has(m.id) ? "waiting" : m.status);

  const counted = (list: OrgMember[]) => {
    const people = list.filter((m) => m.kind === "person").length;
    const agents = list.length - people;
    return [people > 0 && plural(people, "person", "people"), agents > 0 && plural(agents, "agent")].filter(Boolean).join(", ");
  };
  const summary = given.length ? [counted(members), asks.length > 0 && plural(asks.length, "open request"), loose.length > 0 && `${loose.length} without an owner`].filter(Boolean).join(", ") : "";

  const memberCard = (m: OrgMember, row?: Row) => {
    const box = layout?.at.get(m.id);
    const place: CSSProperties | undefined = box ? { left: box.x, top: box.y, width: box.width } : row ? { marginInlineStart: row.depth * NODE_INDENT } : undefined;
    if (bones) return <NodeCard key={m.id} node={m.id} style={place} className={cx(m.kind === "person" && "ds-org__person")} lead={<Skeleton width={m.kind === "person" ? 20 : 16} height={m.kind === "person" ? 20 : 16} radius={m.kind === "person" ? 10 : 4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={112} height={8} />} />;
    const status = statusOf(m);
    const mine = asks.filter((e) => e.at === m.id);
    const [ask] = mine;
    const kids = row?.node?.kids ?? [];
    const shut = kids.length > 0 && folds.has(m.id);
    const inside = shut ? everyone(row!.node!).slice(1).map((n) => n.member) : [];
    const insideAsks = asks.filter((e) => e.at !== m.id && inside.some((k) => k.id === e.at)).length;
    const failed = inside.filter((k) => statusOf(k) === "failed").length;
    const line = m.kind === "person" ? m.role : m.task ?? m.role;
    const stop = m.id === (row ? treeStop : looseStop);
    return (
      <NodeCard
        key={m.id} node={m.id} status={status} press open={openId === m.id} near={!!over && over !== m.id && chain.has(m.id)} style={place} data-glide={box ? m.id : undefined}
        className={cx(m.kind === "person" && "ds-org__person", ask && "ds-org__asked")}
        role={row ? "treeitem" : "listitem"} aria-level={row ? row.depth + 1 : undefined} aria-expanded={kids.length ? !shut : undefined} aria-haspopup="dialog" tabIndex={stop ? 0 : -1}
        onFocus={() => { setFocused(m.id); setOver(m.id); }} onBlur={() => setOver(null)} onPointerEnter={() => setOver(m.id)} onPointerLeave={() => setOver(null)} onKeyDown={(e) => onKeyDown(e, m.id, row)}
        onClick={(e) => { if (!(e.target as Element).closest("button")) setOpen(openId === m.id ? null : m.id); }}
        lead={m.kind === "person" ? <Avatar name={m.name} src={m.avatar} seed={m.id} size={20} aria-hidden /> : <AgentMark id={m.id} color={m.color ?? agentColor(members.filter((k) => k.kind === "agent").indexOf(m))} working={status === "running"} />}
        name={m.name} aside={m.kind === "agent" && status !== "waiting" ? m.model : undefined}
        end={(status && status !== "done") || kids.length > 0 ? (
          <>
            {status && status !== "done" && <StatusTag status={status} />}
            {/* With the keyboard it is the left and right arrow, as in every tree */}
            {kids.length > 0 && <button type="button" tabIndex={-1} aria-hidden="true" className="ds-org__fold" title={shut ? "Show who is under it" : "Fold"} onClick={() => fold(m.id)}><Chevron open={!shut} /></button>}
          </>
        ) : undefined}
        line={line}
      >
        {shut && <NodeMeta><span>{counted(inside)}</span>{insideAsks > 0 && <Badge tone="warning" dot>{plural(insideAsks, "request")}</Badge>}{failed > 0 && <Badge tone="danger">{`${failed} failed`}</Badge>}</NodeMeta>}
        {!row && <NodeMeta><Badge tone="warning">No owner</Badge></NodeMeta>}
        {ask && (
          <div className="ds-org__ask">
            <p>{ask.from !== m.id && <b>{`${nameOf(ask.from)}: `}</b>}{ask.title}</p>
            {ask.detail && <p>{ask.detail}</p>}
            {onAnswer && (
              <div className="ds-node__actions">
                <Button size="sm" loading={busy === `${ask.id} approved`} disabled={!!busy && busy !== `${ask.id} approved`} aria-label={`Approve: ${ask.title}`} onClick={(e) => answer(e, ask, "approved")}>Approve</Button>
                <Button size="sm" variant="secondary" loading={busy === `${ask.id} denied`} disabled={!!busy && busy !== `${ask.id} denied`} aria-label={`Deny: ${ask.title}`} onClick={(e) => answer(e, ask, "denied")}>Deny</Button>
                {mine.length > 1 && <span>{`${mine.length - 1} more after this`}</span>}
              </div>
            )}
            {error?.action.startsWith(`${ask.id} `) && <span className="ds-node__error" role="alert">{error.text}</span>}
          </div>
        )}
      </NodeCard>
    );
  };

  const current = given.find((m) => m.id === openId);
  const last = asks[asks.length - 1];
  return (
    <section className={cx("ds-org", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-org-chart">{css}</Style>
      <DiagramHead title={title} summary={summary} />
      {!members.length ? <p className="ds-diagram__none">Nobody here yet. People show up here with the agents they own.</p> : (
        <>
          {rows.length > 0 && (
            <div className="ds-org__tree" ref={canvas} role={bones ? undefined : "tree"} aria-label={bones ? undefined : title} data-wide={wide || undefined} style={layout ? { width: layout.width, height: layout.height } : undefined}>
              {layout && (
                <WireLayer width={layout.width} height={layout.height}>
                  {[...layout.ways].sort((a, b) => rank(a[0]) - rank(b[0])).map(([id, points]) => <Wire key={id} d={bent(points)} active={rank(id) === 2} color={rank(id) === 1 ? "var(--ds-orange)" : undefined} />)}
                  {asks.filter((e) => !early.has(e.id)).slice(-3).map((e) => {
                    const d = lightOf(e.route);
                    return d && <Wire key={`light ${e.id}`} d={d} color="transparent" light lightKey={e.id} />;
                  })}
                </WireLayer>
              )}
              {rows.map((r) => {
                if (r.member) return memberCard(r.member, r);
                const box = layout?.at.get(r.id);
                return (
                  <NodeMore
                    key={r.id} data-node={r.id} data-glide={box ? r.id : undefined} role="treeitem" aria-level={r.depth + 1} tabIndex={r.id === treeStop ? 0 : -1} style={box ? { left: box.x, top: box.y } : { marginInlineStart: r.depth * NODE_INDENT }}
                    onFocus={() => setFocused(r.id)} onKeyDown={(e) => onKeyDown(e, r.id, r)} onClick={() => showMore(r)}
                  >{`${r.more} more ${r.people ? "people" : r.more === 1 ? "agent" : "agents"}`}</NodeMore>
                );
              })}
            </div>
          )}
          {loose.length > 0 && !bones && (
            <div className="ds-org__loose" role="list" aria-label="Agents without an owner">{loose.map((m) => memberCard(m))}</div>
          )}
        </>
      )}
      <NodeDetails title={current?.name ?? ""} note={current && (current.task ?? current.role)} open={!!current} onClose={() => setOpen(null)} anchor={{ get current() { return card(openId); } }} rows={current && facts(current)} />
      <Announce>{last ? `${nameOf(last.from)} asks ${last.at === last.from ? "but has no owner" : nameOf(last.at)}: ${last.title}` : ""}</Announce>
    </section>
  );
}

const css = `
.ds-org { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-org__tree { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-org__tree[data-wide] { display: block; max-width: none; margin-inline: auto; }
.ds-org .ds-node { min-width: 0; width: auto; }
.ds-org .ds-nodemore { margin-top: 0; }
.ds-org__tree[data-wide] > .ds-node, .ds-org__tree[data-wide] > .ds-nodemore { position: absolute; }
/* A face is a little larger than a mark */
.ds-org__person > .ds-node__who { gap: 8px; }
.ds-org__person > .ds-node__who > .ds-node__lead { width: 20px; height: 20px; }
.ds-org .ds-node__end { align-items: center; gap: 4px; }
/* 24px to hit, 16px of room */
.ds-org__fold { all: unset; display: grid; place-items: center; width: 24px; height: 24px; margin: -2px -6px -2px -2px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-org__fold:hover { background: var(--ds-subtle-strong); color: var(--ds-ink); }
.ds-org .ds-node.ds-org__asked:not([data-near]) { box-shadow: 0 0 0 1px var(--ds-orange); }
.ds-org__ask { margin-top: 8px; padding-top: 8px; border-top: 1px solid var(--ds-border); }
.ds-org__ask > p { margin: 0; overflow-wrap: anywhere; }
.ds-org__ask > p + p { margin-top: 2px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-org__ask b { font-weight: 500; }
.ds-org__ask .ds-node__actions { align-items: center; }
.ds-org__ask .ds-node__actions > span { margin-inline-start: 2px; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-org__loose { margin-top: 24px; display: grid; align-items: start; grid-template-columns: repeat(auto-fill, minmax(min(100%, ${NODE_WIDTH}px), 1fr)); gap: 8px; }
.ds-org__tools { display: flex; flex-wrap: wrap; gap: 4px; }
.ds-org__fold:focus-visible { outline: 2px solid var(--ds-focus); }
`;
