"use client";

import { useRef, useState, type ReactNode } from "react";
import { AgentMark, Announce, cx, DIAGRAM_FROM, DiagramHead, formatAgo, formatCount, Hidden, NodeCard, NodeDetails, plural, Style, useAction, useControllable, useGlide, useNodeBoxes, useNow, useSize, Wires, NodeMore, type Agent, type WireLink } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Feedback Memory – what people corrected on the left, the rules an agent made of it on the right.
 * Built for this kit from specs/components/feedback-memory.md.
 *
 * It is about trust: from every rule a person gets back to the words it came from, also to the ones that are folded
 * away. A new rule hangs on a dashed wire and says that it isn't in use, until somebody keeps it. Forgetting one takes
 * the rule; what people said stays, marked as not kept.
 */

export type MemoryFeedback = {
  id: string;
  /** Their words */
  text: string;
  author?: string;
  /** Where they said it: "Support inbox" */
  source?: string;
  /** Epoch ms */
  at?: number;
  /** The rule it became. Left out while the agent still learns from it. A rule that isn't there was forgotten */
  rule?: string;
};
export type MemoryRule = {
  id: string;
  text: string;
  /** "Tone", "Length" */
  topic?: string;
  /** How often it was used since it was kept */
  used?: number;
  /** new: waits for a person and isn't used */
  state: "new" | "kept";
};

export type FeedbackMemoryProps = {
  /** Oldest first */
  feedback: MemoryFeedback[];
  rules: MemoryRule[];
  agent: Agent;
  /** Then hand in the rule as kept. Return a promise to show that it is on its way, reject to say why not */
  onKeep?: (id: string) => void | Promise<unknown>;
  /** Then hand in the rules without it */
  onForget?: (id: string) => void | Promise<unknown>;
  title?: string;
  /** Corrections shown, the newest ones, and rules */
  limit?: number;
  /** The rule whose corrections are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** For stories and tests */
  now?: number;
  loading?: boolean;
  className?: string;
};

/** Older corrections that one press brings back */
const STEP = 20;
const EARLIER = "earlier";
const BONES = ["a", "b", "c"];

/** Two entries with one id would share a card */
const once = <T extends { id: string }>(list: T[]) => [...new Map([...list].reverse().map((x) => [x.id, x])).values()].reverse();

/** The rules in sight: every new one, the ones that belong to what is in sight on the left, then the latest */
export function rulesInSight(rules: MemoryRule[], shown: MemoryFeedback[], limit: number): MemoryRule[] {
  const keep = new Set(rules.filter((r) => r.state === "new" || shown.some((f) => f.rule === r.id)).map((r) => r.id));
  for (const r of [...rules].reverse()) if (keep.size < limit) keep.add(r.id);
  return rules.filter((r) => keep.has(r.id));
}

export function FeedbackMemory({ feedback: given, rules: givenRules, agent, onKeep, onForget, title = "Feedback memory", limit = 8, open: openProp, defaultOpen = null, onOpenChange, now: nowProp, loading, className }: FeedbackMemoryProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const now = useNow(given.length > 0, 60_000, nowProp);
  const { busy, error, run } = useAction(root, heading);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [over, setOver] = useState<string | null>(null);
  const [more, setMore] = useState(0);
  const [allRules, setAllRules] = useState(false);

  const feedback = once(given);
  const rules = once(givenRules);
  const bones = !!loading && !feedback.length && !rules.length;
  const shown = feedback.slice(-(limit + more));
  const earlier = feedback.slice(0, feedback.length - shown.length);
  const shownRules = allRules ? rules : rulesInSight(rules, shown, limit);
  const behind = (id: string) => feedback.filter((f) => f.rule === id);
  const ruleOf = (f: MemoryFeedback) => rules.find((r) => r.id === f.rule);

  /* ---- Wires: from what was said to the rule. What is folded away hangs on its count ---- */
  const nodes = [...(earlier.length ? [EARLIER] : []), ...shown.map((f) => `said ${f.id}`), ...shownRules.map((r) => `rule ${r.id}`)];
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${nodes.join("\n")}`);
  const joined = bones ? BONES.map((b) => ({ id: b, from: `said ${b}`, to: `rule ${b}`, rule: undefined })) : [
    ...shown.flatMap((f) => { const rule = shownRules.find((r) => r.id === f.rule); return rule ? [{ id: f.id, from: `said ${f.id}`, to: `rule ${rule.id}`, rule }] : []; }),
    ...shownRules.filter((r) => earlier.some((f) => f.rule === r.id)).map((rule) => ({ id: `${EARLIER} ${rule.id}`, from: EARLIER, to: `rule ${rule.id}`, rule })),
  ];
  // What is open stays lit while the pointer is on its words
  const at = [over, openId && `rule ${openId}`].find((id) => id && nodes.includes(id)) ?? null;
  const links = joined.map((l): WireLink => {
    const active = !!at && (l.from === at || l.to === at);
    return { id: l.id, from: l.from, to: l.to, status: l.rule?.state === "new" ? "queued" : "done", active, muted: (!!at && !active) || undefined };
  });
  const near = new Set(links.filter((l) => l.active).flatMap((l) => [l.from, l.to]));
  // One light when a correction arrives at its rule. The count has none: nothing happened, it was only folded
  const lights = bones ? [] : joined.filter((l) => l.from !== EARLIER).map((l) => ({ id: l.id, through: [l.from, l.to] }));
  useGlide(canvas, { enabled: wide });

  const trace = (id: string) => ({ onPointerEnter: () => setOver(id), onPointerLeave: () => setOver(null) });
  const focus = (id: string) => ({ onFocus: () => setOver(id), onBlur: () => setOver(null) });

  /* ---- Words ---- */
  const inUse = rules.filter((r) => r.state === "kept").length;
  const waiting = rules.length - inUse;
  const summary = [inUse && `${plural(inUse, "rule")} in use`, waiting && `${formatCount(waiting)} new ${inUse ? "one" : "rule"}${waiting === 1 ? " waits" : "s wait"} for you`].filter(Boolean).join(", ")
    || (feedback.length ? "No rules yet" : "");
  const who = (f: MemoryFeedback) => [f.author, f.source].filter(Boolean).join(", ");
  const when = (f: MemoryFeedback) => f.at !== undefined && <time dateTime={new Date(f.at).toISOString()} title={new Date(f.at).toLocaleString()}>{formatAgo(f.at, now)}</time>;
  const by = (f: MemoryFeedback) => (
    <span className="ds-memory__by">{f.author && <Avatar name={f.author} size={20} aria-hidden="true" />}{who(f) && <span title={who(f)}>{who(f)}</span>}{when(f)}</span>
  );

  const said = (f: MemoryFeedback) => {
    const rule = ruleOf(f);
    const became = rule ? `Became the rule: ${rule.text}` : f.rule ? "Not kept as a rule" : `${agent.name} still learns from this`;
    return (
      <li key={f.id} data-glide={`said ${f.id}`}>
        <NodeCard {...trace(`said ${f.id}`)} node={`said ${f.id}`} className="ds-memory__card" near={near.has(`said ${f.id}`)} name={f.text}>
          {by(f)}
          {rule && wide ? <Hidden>{became}</Hidden> : <span className="ds-memory__became" title={rule ? became : undefined}>{rule ? `Became: ${rule.text}` : became}</span>}
        </NodeCard>
      </li>
    );
  };

  const learned = (r: MemoryRule) => {
    const from = behind(r.id).length;
    const fresh = r.state === "new";
    const doing = busy === `keep ${r.id}` || busy === `forget ${r.id}`;
    return (
      <li key={r.id} data-glide={`rule ${r.id}`}>
        <NodeCard {...trace(`rule ${r.id}`)} {...focus(`rule ${r.id}`)} node={`rule ${r.id}`} role="group" aria-label={r.text} data-fresh={fresh || undefined} className="ds-memory__card" near={near.has(`rule ${r.id}`)} name={r.text}>
          <span className="ds-memory__facts">
            {fresh ? <Badge tone="warning">Not in use yet</Badge> : <span>{r.used ? `Used ${formatCount(r.used)}×` : "Not used so far"}</span>}
            {r.topic && <span className="ds-memory__topic" title={r.topic}>{r.topic}</span>}
            {from ? <button type="button" className="ds-memory__from" aria-haspopup="dialog" aria-expanded={openId === r.id} onClick={() => setOpen(openId === r.id ? null : r.id)}>{plural(from, "correction")}</button> : <span>No correction behind it</span>}
          </span>
          {fresh && (onKeep || onForget) && (
            <div className="ds-node__actions">
              {onKeep && <Button size="sm" loading={busy === `keep ${r.id}`} disabled={doing && busy !== `keep ${r.id}`} onClick={() => run(`keep ${r.id}`, () => onKeep(r.id), { fallback: "It couldn't be kept. It still isn't in use." })}>Keep</Button>}
              {onForget && <Button size="sm" variant="ghost" loading={busy === `forget ${r.id}`} disabled={doing && busy !== `forget ${r.id}`} onClick={() => run(`forget ${r.id}`, () => onForget(r.id), { fallback: "It couldn't be forgotten. It still isn't in use." })}>Forget</Button>}
            </div>
          )}
          {error && (error.action === `keep ${r.id}` || error.action === `forget ${r.id}`) && <span className="ds-node__error" role="alert">{error.text}</span>}
        </NodeCard>
      </li>
    );
  };

  const bone = (side: string) => BONES.map((b) => (
    <li key={b}><NodeCard node={`${side} ${b}`} name={<Skeleton line="20px" width={side === "said" ? 168 : 144} height={10} />}><Skeleton line="20px" width={104} height={8} /></NodeCard></li>
  ));
  const open = rules.find((r) => r.id === openId);
  const back = () => {
    setMore(more + STEP);
    // Its button is gone with the last of them
    if (earlier.length <= STEP) heading.current?.focus();
  };

  return (
    <section className={cx("ds-memory", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="feedback-memory">{css}</Style>
      <DiagramHead title={title} summary={bones ? "" : summary} headingRef={heading} />
      {!bones && !feedback.length && !rules.length ? <p className="ds-diagram__none">No corrections yet. What people tell {agent.name} shows up here, next to the rule it becomes.</p> : (
        <div className="ds-memory__canvas" ref={canvas} data-wide={wide || undefined}>
          {wide && <Wires boxes={boxes} links={links} lights={lights} axis="right" shape="curve" glide />}
          <div className="ds-memory__side" data-side="rules">
            <h4>{!bones && <AgentMark id={agent.id} color={agent.color} />}{bones ? "What it learned" : `What ${agent.name} learned`}</h4>
            {!bones && !rules.length ? <p className="ds-memory__quiet">No rules yet</p> : <ul>{bones ? bone("rule") : shownRules.map(learned)}</ul>}
            {rules.length > shownRules.length && <NodeMore className="ds-memory__more" onClick={() => { setAllRules(true); heading.current?.focus(); }}>{plural(rules.length - shownRules.length, "more rule")}</NodeMore>}
          </div>
          <div className="ds-memory__side" data-side="said">
            <h4>What people said</h4>
            {earlier.length > 0 && <NodeMore {...trace(EARLIER)} {...focus(EARLIER)} data-node={EARLIER} data-glide={EARLIER} className="ds-memory__more" near={near.has(EARLIER)} onClick={back}>{formatCount(earlier.length)} earlier</NodeMore>}
            {!bones && !feedback.length ? <p className="ds-memory__quiet">Nothing yet</p> : <ul>{bones ? bone("said") : shown.map(said)}</ul>}
          </div>
        </div>
      )}
      <NodeDetails title={open?.text ?? ""} note={open && `From ${plural(behind(open.id).length, "correction")}, newest first`} open={!!open && behind(open.id).length > 0} onClose={() => setOpen(null)}
        anchor={{ get current() { return openId === null ? null : canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(`rule ${openId}`)}"] .ds-memory__from`) ?? null; } }}>
        <ul className="ds-memory__quotes" tabIndex={0} aria-label="What people said">{open && behind(open.id).reverse().map((f) => <li key={f.id}><p>{f.text}</p>{by(f)}</li>)}</ul>
      </NodeDetails>
      <Announce>{bones ? "" : summary}</Announce>
    </section>
  );
}

const css = `
.ds-memory { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-memory__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px; max-width: 480px; }
/* The rules come first in the page, for a reader and on a phone. Next to each other, what was said stands before them */
.ds-memory__canvas[data-wide] { grid-template-columns: minmax(0, 312px) minmax(0, 312px); justify-content: space-between; column-gap: 72px; max-width: none; }
.ds-memory__canvas[data-wide] > .ds-memory__side { grid-row: 1; display: flex; flex-direction: column; }
.ds-memory__canvas[data-wide] > [data-side="said"] { grid-column: 1; }
.ds-memory__canvas[data-wide] > [data-side="rules"] { grid-column: 2; }
/* The shorter side stands in the middle of the longer one, below its title */
.ds-memory__canvas[data-wide] ul { margin-block: auto; }
.ds-memory__side { position: relative; min-width: 0; }
.ds-memory__side > h4 { display: flex; align-items: center; gap: 6px; margin: 0 0 8px; font: 500 12px/16px var(--ds-font); color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-memory__side > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-memory__side li { min-width: 0; }
.ds-memory__card .ds-node__name { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 4; white-space: normal; overflow-wrap: anywhere; }
/* Nobody should keep what can't be read to the end */
.ds-memory__card[data-fresh] .ds-node__name { display: block; }
.ds-memory__side[data-side="said"] .ds-node__name { font-weight: 400; }
.ds-memory__by, .ds-memory__facts { display: flex; align-items: center; gap: 6px; margin-top: 6px; color: var(--ds-muted); font-size: 12px; line-height: 20px; font-variant-numeric: tabular-nums; }
.ds-memory__by > span:not(.ui-avtc), .ds-memory__topic { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-memory__by > .ui-avtc { flex: none; }
.ds-memory__by > time { flex: none; margin-inline-start: auto; }
.ds-memory__facts { gap: 10px; }
.ds-memory__facts > :not(.ds-memory__topic) { flex: none; }
.ds-memory__became { display: block; margin-top: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-memory__quiet { margin: 0; color: var(--ds-muted); }
.ds-memory__from { all: unset; margin-inline-start: auto; padding: 0 6px; margin-inline-end: -6px; border-radius: 6px; cursor: pointer; }
.ds-memory__facts > span:last-child { margin-inline-start: auto; }
.ds-memory__from:hover, .ds-memory__from[aria-expanded="true"] { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-memory__from:focus-visible, .ds-memory__quotes:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
/* As wide as the cards, so its wires don't run across them */
.ds-memory__side[data-side="said"] > .ds-memory__more { width: 100%; margin: 0 0 8px; }
.ds-memory__quotes { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; max-height: 260px; overflow-y: auto; border-radius: 4px; }
.ds-memory__quotes p { margin: 0; overflow-wrap: anywhere; }
.ds-memory__quotes .ds-memory__by { margin-top: 2px; }
`;
