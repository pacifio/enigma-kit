"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Announce, cx, DIAGRAM_FROM, DiagramHead, formatClock, Hidden, layoutTree, LEVEL_GAP, NODE_GAP, NODE_INDENT, NODE_WIDTH, NodeCard, plural, StatusGlyph, Style, treeStep, useAction, useControllable, useGlide, useNodeBoxes, useSize, WireLabel, Wires, NodeMore, NodeDetails, type Box, type Fact, type RunStatus, type TreeInput, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Root Cause Tree – how an agent finds out why something failed: the failure on top, what could be behind it below,
 * and one idea after the other checked, ruled out or confirmed.
 * Built for this kit from specs/components/root-cause-tree.md.
 *
 * What was ruled out is worth as much as what was found, so it stays, quiet, with its reason on the card. Only a
 * confirmed cause whose whole way up is confirmed as well lights that way: a cause that needs a second one to do harm
 * hasn't explained anything yet. Every card keeps room for two lines, so an answer never moves the rows below.
 */

export type CauseEvidence = {
  /** What it is: "Log", "Diff", "Call" */
  kind: string;
  /** Where it is from: "cart.test.ts:88" */
  source?: string;
  /** The lines, shown as code */
  content: string;
  /** ts, json, bash … colors them */
  language?: string;
};

export type Cause = {
  id: string;
  /** The idea in a few words: "Coupon rounded twice" */
  title: string;
  /** For its children: one of them is enough ("any"), or they only cause it together ("all") */
  gate?: "any" | "all";
  evidence?: CauseEvidence;
  /** The files it touches */
  files?: string[];
  /** When it was checked, ms from the start of the search */
  at?: number;
  /** What could be behind it */
  children?: Cause[];
} & (
  | { status?: "open" | "checking" | "confirmed"; /** Why it is confirmed, or what is looked at right now */ reason?: string }
  | { status: "ruled-out"; /** Never left out: without it nobody can trust that it is ruled out */ reason: string }
);
export type CauseStatus = NonNullable<Cause["status"]>;

/** What went wrong. Its children are the first ideas */
export type Failure = Pick<Cause, "id" | "title" | "gate" | "evidence" | "files" | "children"> & { /** A short line: "1 of 48 tests" */ detail?: string };

export type RootCauseTreeProps = {
  failure?: Failure | null;
  title?: string;
  /** Shows Fix it on a root cause. Return a promise and the button waits for it */
  onFix?: (causeId: string) => void | Promise<unknown>;
  /** Shows Retry from here on a root cause */
  onRetry?: (causeId: string) => void | Promise<unknown>;
  /** The card whose evidence is open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Cards shown at once. What is being checked or confirmed stays visible */
  limit?: number;
  loading?: boolean;
  className?: string;
};

type Item = { id: string; title: string; status: CauseStatus | "failure"; reason?: string; gate?: "any" | "all"; evidence?: CauseEvidence; files?: string[]; at?: number; children: Cause[]; parentId?: string; depth: number };

/** Every cause in reading order, the failure first */
export function causeOrder(failure: Failure): Item[] {
  const out: Item[] = [{ ...failure, status: "failure", reason: failure.detail, children: failure.children ?? [], depth: 0 }];
  const walk = (list: Cause[], parentId: string, depth: number) => {
    for (const c of list) {
      out.push({ ...c, status: c.status ?? "open", children: c.children ?? [], parentId, depth });
      walk(c.children ?? [], c.id, depth + 1);
    }
  };
  walk(failure.children ?? [], failure.id, 1);
  return out;
}

/** The root causes, and every id on the way from them to the failure. A confirmed cause under one that isn't doesn't count */
export function rootCauses(failure: Failure): { roots: string[]; path: Set<string> } {
  const roots: string[] = [];
  const path = new Set<string>();
  const walk = (list: Cause[]): boolean => list.map((c) => {
    if (c.status !== "confirmed") return false;
    path.add(c.id);
    if (!walk(c.children ?? [])) roots.push(c.id);
    return true;
  }).some(Boolean);
  if (walk(failure.children ?? [])) path.add(failure.id);
  return { roots, path };
}

const LOOKS: Record<Item["status"], { is: RunStatus; word: string }> = {
  failure: { is: "failed", word: "Failed" },
  open: { is: "queued", word: "Not checked yet" },
  checking: { is: "running", word: "Checking" },
  "ruled-out": { is: "skipped", word: "Ruled out" },
  confirmed: { is: "done", word: "Confirmed" },
};
const GATES = { any: "Any is enough", all: "All must hold" } as const;
/** Card widths to try before the tree becomes a list */
const COLUMNS = [NODE_WIDTH, 188, 168];
/** Room for the gate's words between two levels. More than two cards of a row can differ in height, so no wire runs through a taller neighbor */
const GATE_GAP = 52;
const BONES: Failure = { id: "bone", title: "", children: ["a", "b", "c"].map((id) => ({ id: `bone-${id}`, title: "" })) };

export function RootCauseTree({ failure: given, title = "Root cause", onFix, onRetry, open: openProp, defaultOpen = null, onOpenChange, limit = 24, loading, className }: RootCauseTreeProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const { busy, error, run, clearError } = useAction<string>(root, foot);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [over, setOver] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [sent, setSent] = useState<{ of?: string; done: string[] }>({ done: [] });
  // Another failure starts from nothing
  if (sent.of !== given?.id) setSent({ of: given?.id, done: [] });

  const bones = !!loading && !given;
  const failure = bones ? BONES : given;
  const items = useMemo(() => (failure ? causeOrder(failure) : []), [failure]);
  const { roots, path } = useMemo(() => (failure ? rootCauses(failure) : { roots: [], path: new Set<string>() }), [failure]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  /** The card and everything above it, up to the failure */
  const upFrom = (id: string) => {
    const line: string[] = [];
    for (let at: string | undefined = id; at && byId.has(at) && !line.includes(at); at = byId.get(at)!.parentId) line.push(at);
    return line;
  };

  /* ---- What shows: a cut leaves out the end, but nothing that is being checked or confirmed, nor what is above it ---- */
  const keep = new Set(items.filter((i) => i.status === "checking" || i.status === "confirmed").flatMap((i) => upFrom(i.id)));
  const cut = !all && items.length > limit + 1;
  const shown = cut ? items.filter((i, n) => n < limit || keep.has(i.id)) : items;
  const ids = shown.map((i) => i.id).join("\n");
  const gated = (i: Item) => i.children.length > 1 && shown.some((s) => s.parentId === i.id);

  /* ---- Places ---- */
  const [measured] = useNodeBoxes(canvas, ids);
  const layout = useMemo(() => {
    if (!shown.length || width < DIAGRAM_FROM) return null;
    const input = (id: string): TreeInput<never> => ({ id, children: shown.filter((i) => i.parentId === id).map((i) => input(i.id)) });
    const gapY = shown.some(gated) ? GATE_GAP : LEVEL_GAP.down;
    for (const column of COLUMNS) {
      const made = layoutTree(input(shown[0].id), { size: (id) => ({ width: column, height: measured.get(id)?.height || 74 }), gapX: NODE_GAP, gapY });
      if (made.width <= width) return { boxes: new Map<string, Box>(made.nodes.map((n) => [n.id, n])), width: made.width, height: made.height };
    }
    return null;
  }, [ids, measured, width]); // eslint-disable-line react-hooks/exhaustive-deps
  const wide = !!layout;
  useGlide(canvas, { enabled: wide && measured.size > 0 });

  /* ---- Wires ---- */
  const traced = over && byId.has(over) ? new Set(upFrom(over)) : null;
  const links: WireLink[] = shown.filter((i) => i.parentId).map((i) => ({ id: i.id, from: i.parentId!, to: i.id, status: bones ? "done" : LOOKS[i.status].is, active: (traced ?? path).has(i.id) }));
  const lights = roots.map((id) => ({ id, through: upFrom(id) }));

  /* ---- Keyboard ---- */
  const order = shown.map((i) => ({ id: i.id, parentId: i.parentId }));
  const stop = order.some((o) => o.id === focused) ? focused : order[0]?.id;
  const card = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  const show = (id: string | null) => {
    clearError();
    setOpen(id);
  };
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = treeStep(e.key, id, order);
    if (/^(Arrow|Home$|End$)/.test(e.key)) e.preventDefault();
    if (to) card(to)?.focus();
  }

  /* ---- Words ---- */
  const word = (i: Item) => (roots.includes(i.id) ? "Root cause" : LOOKS[i.status].word);
  // Without a reason that says so: nobody should take it for checked
  const reason = (i: Item) => i.reason || (i.status === "ruled-out" ? "No reason was given." : "");
  const count = (s: CauseStatus) => items.filter((i) => i.status === s).length;
  const checked = count("ruled-out") + count("confirmed");
  const ideas = Math.max(0, items.length - 1);
  const names = roots.map((id) => byId.get(id)!.title).join(", ");
  const checking = items.find((i) => i.status === "checking");
  const nothing = ideas > 0 && count("ruled-out") === ideas;
  const summary = bones || !ideas ? "" : roots.length ? (roots.length === 1 ? "Cause found" : `${roots.length} causes found`) : nothing ? "Everything ruled out, no cause found" : `${checked} of ${ideas} checked`;
  const said = bones ? "" : roots.length ? `Cause found: ${names}` : nothing ? summary : checking ? `Checking ${checking.title}` : "";

  const current = given && openId ? byId.get(openId) : undefined;
  const kids = current?.children.length ?? 0;
  // The code below already says where it is from
  const files = (current?.files ?? []).filter((f) => f !== current?.evidence?.source);
  const facts: Fact[] = !current ? [] : [
    ...(current.at !== undefined ? [{ label: "Checked at", value: formatClock(current.at) }] : []),
    ...(files.length ? [{ label: files.length === 1 ? "File" : "Files", value: <>{files.map((f) => <span key={f} className="ds-rootcause__file">{f}</span>)}</> }] : []),
    ...(kids > 1 ? [{ label: "Below", value: `${plural(kids, "cause")}. ${GATES[current.gate ?? "any"]}.` }] : []),
  ];
  const actions = !current || !roots.includes(current.id) ? [] : [
    ...(onFix ? [{ key: `fix ${current.id}`, label: "Fix it", after: "Fix started", call: onFix, fallback: "The fix couldn't be started." }] : []),
    ...(onRetry ? [{ key: `retry ${current.id}`, label: "Retry from here", after: "Retry started", call: onRetry, fallback: "It couldn't be started again." }] : []),
  ];

  return (
    <section className={cx("ds-rootcause", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="root-cause-tree">{css}</Style>
      <DiagramHead title={title} summary={summary} />
      {!failure ? <p className="ds-diagram__none">Nothing to explain. When a run fails, the failure shows up here with everything that could be behind it.</p> : (
        <div className="ds-rootcause__canvas" ref={canvas} role={bones ? undefined : "tree"} aria-label={bones ? undefined : title} data-wide={wide || undefined} style={layout ? { width: layout.width, height: layout.height } : undefined}>
          {layout && <Wires boxes={layout.boxes} links={links} lights={lights} glide />}
          {shown.map((i) => {
            const p = layout?.boxes.get(i.id);
            const place = p ? { left: p.x, top: p.y, width: p.width } : { marginInlineStart: Math.min(i.depth, 6) * NODE_INDENT };
            if (bones) return <NodeCard key={i.id} node={i.id} style={place} lead={<Skeleton width={16} height={16} radius={8} />} name={<Skeleton line="20px" width={110} height={10} />} line={<Skeleton line="16px" width={150} height={8} />} />;
            const gate = gated(i) && GATES[i.gate ?? "any"];
            return [
              <NodeCard
                key={i.id} as="button" node={i.id} status={LOOKS[i.status].is} open={openId === i.id} data-glide={wide ? i.id : undefined} style={place}
                className={roots.includes(i.id) ? "ds-rootcause__root" : undefined}
                role="treeitem" aria-level={i.depth + 1} aria-haspopup="dialog" aria-expanded={openId === i.id} tabIndex={i.id === stop ? 0 : -1}
                onClick={() => show(openId === i.id ? null : i.id)} onKeyDown={(e) => onKeyDown(e, i.id)}
                onFocus={() => { setFocused(i.id); setOver(i.id); }} onBlur={() => setOver(null)} onPointerEnter={() => setOver(i.id)} onPointerLeave={() => setOver(null)}
                lead={<StatusGlyph status={LOOKS[i.status].is} title={i.status === "failure" ? "Failed" : undefined} />} name={i.title}
                line={i.status === "failure" ? i.reason : <><b>{word(i)}</b>{reason(i) && `. ${reason(i)}`}</>}
              >
                {gate && <Hidden>{`. Of the ${i.children.length} below: ${gate}`}</Hidden>}
              </NodeCard>,
              // On the wire where it splits, or over the ones it is about
              gate && (p ? <WireLabel key={`gate ${i.id}`} at={{ x: p.x + p.width / 2, y: (p.y + p.height + layout!.boxes.get(shown.find((s) => s.parentId === i.id)!.id)!.y) / 2 }} data-glide={`gate ${i.id}`} aria-hidden="true">{gate}</WireLabel>
                : <p key={`gate ${i.id}`} className="ds-rootcause__gate" aria-hidden="true" style={{ marginInlineStart: Math.min(i.depth + 1, 6) * NODE_INDENT }}>{gate}</p>),
            ];
          })}
        </div>
      )}
      {given && !ideas && <p className="ds-rootcause__none">No ideas yet. What could be behind it shows up here as the agent thinks of it.</p>}
      {cut && shown.length < items.length && <NodeMore onClick={() => setAll(true)}>{`${items.length - shown.length} more`}</NodeMore>}
      <NodeDetails width={360} title={current?.title ?? ""} note={current ? (current.status === "failure" ? current.reason ?? "" : `${word(current)}${reason(current) ? `. ${reason(current)}` : ""}`) : ""} open={!!current} onClose={() => show(null)} anchor={{ get current() { return openId ? card(openId) : null; } }} rows={facts}>
        {current?.evidence ? <CodeBlock code={current.evidence.content} language={current.evidence.language} filename={[current.evidence.kind, current.evidence.source].filter(Boolean).join(", ")} maxHeight={200} />
          : current && (current.status === "ruled-out" || current.status === "confirmed") && <p className="ds-rootcause__proof">No evidence was attached.</p>}
        {actions.length > 0 && (
          <div className="ds-node__actions" ref={foot} tabIndex={-1}>
            {actions.map((a, n) => sent.done.includes(a.key) ? <span key={a.key} className="ds-rootcause__sent" role="status">{a.after}</span>
              : <Button key={a.key} size="sm" variant={n ? "secondary" : "primary"} loading={busy === a.key} onClick={() => run(a.key, () => a.call(current!.id), { fallback: a.fallback, done: () => setSent((s) => (s.of === given?.id ? { ...s, done: [...s.done, a.key] } : s)) })}>{a.label}</Button>)}
          </div>
        )}
        {error && current && error.action.endsWith(` ${current.id}`) && <span className="ds-node__error" role="alert">{error.text}</span>}
      </NodeDetails>
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-rootcause { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-rootcause__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-rootcause__canvas[data-wide] { display: block; max-width: none; margin-inline: auto; }
.ds-rootcause__canvas .ds-node { min-width: 0; width: auto; }
.ds-rootcause__canvas[data-wide] > .ds-node { position: absolute; }
/* An idea is half a sentence, so it may take two lines. The whole of it is in the details */
.ds-rootcause .ds-node__who { align-items: flex-start; }
.ds-rootcause .ds-node__lead { margin-top: 2px; }
.ds-rootcause .ds-node__name { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; text-wrap: balance; }
/* Two lines from the start: an answer must not move the rows below */
.ds-rootcause__canvas[data-wide] .ds-node[role="treeitem"][aria-level]:not([aria-level="1"]) .ds-node__line { min-height: 32px; }
.ds-rootcause .ds-node__line b { font-weight: 500; }
.ds-rootcause .ds-rootcause__root { box-shadow: 0 0 0 1px var(--ds-wire-active); }
.ds-rootcause__root .ds-node__line b { color: var(--ds-accent-ink); }
.ds-rootcause__gate { margin: 0; padding: 4px 12px 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-weight: 500; }
.ds-rootcause__none { margin: 16px 0 0; color: var(--ds-muted); text-align: center; text-wrap: balance; }
.ds-rootcause__file { display: block; }
.ds-rootcause__proof { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-rootcause .ds-facts ~ .ds-rootcause__proof { margin-top: 12px; }
.ds-rootcause .ds-node__actions { margin-top: 12px; align-items: center; outline: none; border-radius: var(--ds-radius); }
.ds-rootcause .ds-node__actions:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-rootcause__sent { color: var(--ds-muted); font-size: 12px; line-height: 24px; }
`;
