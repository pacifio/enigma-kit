"use client";

import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { AiMagicIcon, CheckmarkCircle02Icon, IdeaIcon, Mail01Icon, RouteIcon, TextSelectionIcon, Wrench01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, formatCost, formatDuration, formatPercent, Hidden, NODE_INDENT, NodeCard, NodeDetails, NodeMeta, plural, StatusTag, Style, useControllable, useNodeBoxes, useSize, Wires, type Fact, type RunStatus, type WireLink } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Decision Pipeline – one request through a short chain of small, typed model calls, and what each one hands on.
 * Built for this kit from specs/components/decision-pipeline.md.
 *
 * The values on the wires are the content, so none is ever cut: they wrap in the gap between two cards, and the row
 * grows with them. The chain breaks into rows like text; between two rows the wire runs back to the left and its
 * values have the full width. All cards of a row are equally high, which is what keeps the wires straight.
 */

export type PipelineValue = {
  /** What it is: "amount" */
  name: string;
  /** What the call found, written out: "$38". Without it the value is missing, and the call asks for it */
  value?: string;
  /** How sure the model was, 0 to 1 */
  confidence?: number;
};
export type PipelineStep = {
  id: string;
  /** One word if it can be: "Extract" */
  name: string;
  /** Picks the icon. Your own word is fine too */
  kind?: "extract" | "check" | "infer" | "route" | (string & {});
  /** The one question it answers: "Charged twice?" */
  ask?: string;
  status: RunStatus;
  model?: string;
  /** What it hands on to the next card */
  values?: PipelineValue[];
  /** Ms it took */
  time?: number;
  /** US dollars */
  cost?: number;
  error?: string;
};
export type PipelineEnd = {
  /** A tool acts, a person decides */
  kind: "tool" | "person";
  /** The tool or the person: "Payments", "Ada Lind" */
  name: string;
  /** What happens: "Refund $38" */
  label: string;
  status: RunStatus;
  /** 16px, of a tool */
  icon?: ReactNode;
  /** A photo, of a person */
  avatar?: string;
};
export type PipelineInput = { id: string; title: string; text?: string; /** Where it came from: "Mail" */ source?: string; /** 16px */ icon?: ReactNode };

export type DecisionPipelineProps = {
  /** The request. A new id starts over with it */
  input?: PipelineInput;
  /** In order */
  steps: PipelineStep[];
  /** Where it ends. Leave it out until that is known */
  end?: PipelineEnd;
  /** The card whose details are open: "input", "end" or the id of a step */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  title?: string;
  loading?: boolean;
  className?: string;
};

const ICONS: Record<string, typeof Mail01Icon> = { extract: TextSelectionIcon, check: CheckmarkCircle02Icon, infer: IdeaIcon, route: RouteIcon };
const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
/** The narrowest card, and the gap that holds the values, px */
const CARD = 160;
const GAP = 120;

/** How many cards stand next to each other */
export const perRow = (cards: number, width: number) => Math.max(1, Math.min(cards, Math.floor((width + GAP) / (CARD + GAP))));

/** Time and money of all calls, and how many didn't say */
export function totalOf(steps: PipelineStep[]) {
  const ran = steps.filter((s) => s.status === "done" || s.status === "failed");
  const sum = (key: "time" | "cost") => ran.reduce((n, s) => n + (Number.isFinite(s[key]) ? s[key]! : 0), 0);
  return { calls: ran.length, time: sum("time"), cost: sum("cost"), unpriced: ran.filter((s) => !Number.isFinite(s.cost)).length };
}

const BONES: PipelineStep[] = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id: `bone-${id}`, name: "", status: "done" }));

export function DecisionPipeline({ input, steps: given, end, open: openProp, defaultOpen = null, onOpenChange, title = "Decision", loading, className }: DecisionPipelineProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= DIAGRAM_FROM;
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [focused, setFocused] = useState<string | null>(null);

  const bones = !!loading && !given.length;
  const steps = bones ? BONES : given;
  /* ---- The chain: what came in, the calls, where it ends ---- */
  type Link = { id: string; status: RunStatus; values?: PipelineValue[] };
  const chain: Link[] = [...(input ? [{ id: "input", status: "done" as const }] : []), ...steps, ...(end ? [{ id: "end", status: end.status }] : [])];
  const cols = perRow(chain.length, width);
  const cell = (i: number): { card?: CSSProperties; values?: CSSProperties; turns: boolean } => {
    const [row, col] = [Math.floor(i / cols), i % cols];
    const turns = col === cols - 1;
    if (!wide) return { turns: false };
    return { turns, card: { gridArea: `${row * 2 + 1} / ${col * 2 + 1}` }, values: { gridArea: turns ? `${row * 2 + 2} / 1 / auto / -1` : `${row * 2 + 1} / ${col * 2 + 2}` } };
  };
  const [boxes] = useNodeBoxes(canvas, `${wide}|${cols}|${chain.map((c) => c.id).join("\n")}`);
  const links = chain.slice(1).map((c, i): WireLink & { turns: boolean } => ({ id: c.id, from: chain[i].id, to: c.id, status: bones ? "done" : c.status, turns: cell(i).turns }));
  // One light when a card has something to hand on
  const lights = links.filter((l, i) => chain[i].status === "done" && l.status !== "queued").map((l) => ({ id: l.id, through: [l.from, l.to], turns: l.turns }));

  /* ---- Keyboard: the cards are one stop ---- */
  const order = bones ? [] : chain.map((c) => c.id);
  const stop = focused && order.includes(focused) ? focused : order[0];
  const card = (id: string | null) => (id ? canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) : null) ?? null;
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    // Left and right follow the chain, also from the end of a row to the next one
    const to = { ArrowRight: order[i + 1], ArrowLeft: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key] ?? (wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1] }[e.key]);
    if (to) card(to)?.focus();
  }
  const press = (id: string) => ({
    as: "button" as const, node: id, open: openId === id, tabIndex: id === stop ? 0 : -1, "aria-haspopup": "dialog" as const, "aria-expanded": openId === id,
    onFocus: () => setFocused(id), onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id), onClick: () => setOpen(openId === id ? null : id),
  });

  /* ---- In words ---- */
  const total = totalOf(given);
  const at = steps.findIndex((s) => s.status !== "done" && s.status !== "skipped");
  const now = steps[at];
  const place = `step ${at + 1} of ${steps.length}`;
  const missing = steps.flatMap((s) => (s.values ?? []).filter((v) => v.value === undefined)).map((v) => v.name);
  const summary = !given.length ? "" : [
    now ? { failed: `Failed at ${place}`, waiting: `Needs you at ${place}`, stopped: `Stopped at ${place}`, paused: `Paused at ${place}` }[now.status as string] ?? (at === 0 && now.status === "queued" ? plural(steps.length, "step") : `At ${place}`)
      : end?.status === "waiting" ? "Needs you" : end?.status === "failed" ? `${end.label} failed` : plural(total.calls, "call"),
    total.unpriced > 0 && total.unpriced < total.calls && `cost unknown for ${total.unpriced}`,
  ].filter(Boolean).join(", ");
  const said = !given.length || !input ? "" : now ? `${input.title}: ${now.name}${now.status === "running" ? "" : `, ${summary}`}` : end ? `${input.title}: ${end.label}, ${end.kind === "person" ? `${end.name} decides` : end.name}` : "";

  const text = (v: PipelineValue) => `${v.name}: ${v.value ?? "missing"}${v.value !== undefined && v.confidence !== undefined ? ` (${formatPercent(v.confidence)} sure)` : ""}`;
  const lines = (values: PipelineValue[]) => <span className="ds-pipeline__lines">{values.map((v, i) => <span key={i}>{text(v)}</span>)}</span>;
  const currentStep = given.find((s) => s.id === openId);
  const before = currentStep && chain[chain.findIndex((c) => c.id === currentStep.id) - 1];
  const details: { title: string; note?: string; rows: Fact[] } | null = currentStep ? {
    title: currentStep.name, note: currentStep.ask, rows: [
      ...(before?.values?.length ? [{ label: "Came in", value: lines(before.values) }] : []),
      ...(currentStep.values?.length ? [{ label: "Went on", value: lines(currentStep.values) }] : []),
      ...(currentStep.error ? [{ label: "Error", value: currentStep.error }] : []),
      ...(currentStep.model ? [{ label: "Model", value: currentStep.model }] : []),
      ...(Number.isFinite(currentStep.time) ? [{ label: "Time", value: formatDuration(currentStep.time!) }] : []),
      ...(Number.isFinite(currentStep.cost) ? [{ label: "Cost", value: formatCost(currentStep.cost!) }] : []),
    ],
  } : openId === "input" && input ? { title: input.title, note: input.source, rows: input.text ? [{ label: "Text", value: input.text }] : [] }
    : openId === "end" && end ? { title: end.label, rows: [{ label: end.kind === "person" ? "Decides" : "Tool", value: end.name }] } : null;

  const cardOf = (c: Link, style?: CSSProperties) => {
    if (c.id === "input" && input) return <NodeCard {...press("input")} style={style} lead={input.icon ?? icon(Mail01Icon)} name={input.title} line={input.text}>{input.source && <NodeMeta><span>{input.source}</span></NodeMeta>}</NodeCard>;
    if (c.id === "end" && end) {
      const person = end.kind === "person";
      return (
        <NodeCard {...press("end")} style={style} status={end.status} className={cx("ds-pipeline__end", person && "ds-pipeline__person")} data-waiting={end.status === "waiting" || undefined}
          lead={person ? <Avatar name={end.name} src={end.avatar} size={20} aria-hidden /> : end.icon ?? icon(Wrench01Icon)} name={person ? end.name : end.label} line={person ? end.label : end.name}>
          <NodeMeta>{person && <Hidden>A person. </Hidden>}{person && end.status === "done" ? <span>Decided</span> : <StatusTag status={end.status} />}</NodeMeta>
        </NodeCard>
      );
    }
    const s = c as PipelineStep;
    if (bones) return <NodeCard node={s.id} style={style} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={64} height={10} />} line={<Skeleton line="16px" width={104} height={8} />}><NodeMeta><Skeleton line="18px" width={72} height={8} /></NodeMeta></NodeCard>;
    return (
      <NodeCard {...press(s.id)} style={style} status={s.status} lead={icon(ICONS[s.kind ?? ""] ?? AiMagicIcon)} name={s.name} line={s.error ?? s.ask} wrong={!!s.error}>
        <NodeMeta>
          {s.status !== "done" && <StatusTag status={s.status} />}
          {s.status === "done" && <Hidden>Done</Hidden>}
          {(s.status === "done" || s.status === "failed") && <>{Number.isFinite(s.time) && <span>{formatDuration(s.time!)}</span>}{s.status === "done" && <span className="ds-pipeline__cost">{formatCost(s.cost ?? NaN)}</span>}</>}
        </NodeMeta>
      </NodeCard>
    );
  };

  return (
    <section className={cx("ds-pipeline", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="decision-pipeline">{css}</Style>
      <DiagramHead title={title} summary={summary}>
        {total.time > 0 && <span><Hidden>All calls took </Hidden>{formatDuration(total.time)}</span>}
        {total.unpriced < total.calls && <span><Hidden>and cost </Hidden>{formatCost(total.cost)}</span>}
      </DiagramHead>
      {!steps.length ? <p className="ds-diagram__none">No steps yet. A request shows up here with each call it runs through, and what one hands to the next.</p> : (
        <div ref={canvas} className="ds-pipeline__canvas" data-wide={wide || undefined}>
          {wide && [false, true].map((turns) => <Wires key={`${input?.id} ${turns}`} boxes={boxes} axis={turns ? "down" : "right"} links={links.filter((l) => l.turns === turns)} lights={lights.map((l) => ({ id: l.id, through: l.turns === turns ? l.through : [] }))} />)}
          <ol aria-label={bones ? undefined : "Steps"} style={wide ? { gridTemplateColumns: `${`minmax(0, 212px) minmax(${GAP}px, 160px) `.repeat(cols - 1)}minmax(0, 212px)` } : undefined}>
            {chain.map((c, i) => {
              const { card: at, values, turns } = cell(i);
              return (
                <li key={c.id}>
                  {cardOf(c, at)}
                  {(!!c.values?.length || turns) && i < chain.length - 1 && (
                    <div className="ds-pipeline__values" data-turns={turns || undefined} style={values}>
                      {c.values?.map((v, j) => (
                        <span key={j} data-missing={v.value === undefined || undefined}>
                          <em>{v.name}</em> {v.value ?? "asks for it"}{v.value !== undefined && v.confidence !== undefined && <em>{` ${formatPercent(v.confidence)}`}<Hidden> sure</Hidden></em>}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}
      <NodeDetails title={details?.title ?? ""} note={details?.note} open={!!details} onClose={() => setOpen(null)} anchor={{ get current() { return card(openId); } }} rows={details?.rows} />
      <Announce>{missing.length && now ? `${said}. Missing: ${missing.join(", ")}` : said}</Announce>
    </section>
  );
}

const css = `
.ds-pipeline { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-pipeline__canvas { position: relative; max-width: 480px; }
.ds-pipeline__canvas[data-wide] { max-width: none; }
.ds-pipeline__canvas > ol { position: relative; list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-pipeline__canvas > ol > li { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.ds-pipeline__canvas[data-wide] > ol { gap: 0; }
.ds-pipeline__canvas[data-wide] > ol > li { display: contents; }
/* All cards of a row as high as the highest, or the wires between them would have a step */
.ds-pipeline .ds-node { display: flex; flex-direction: column; min-width: 0; }
.ds-pipeline .ds-node__meta { margin-top: auto; padding-top: 6px; min-height: 18px; box-sizing: content-box; }
.ds-pipeline__cost { margin-inline-start: auto; }
/* A face is round and larger than an icon */
.ds-pipeline__person > .ds-node__who > .ds-node__lead { width: 20px; height: 20px; }
.ds-pipeline .ds-pipeline__end[data-waiting] { box-shadow: 0 0 0 1px var(--ds-orange); }
.ds-pipeline__values { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px; min-width: 0; margin-inline-start: ${NODE_INDENT}px; }
.ds-pipeline__canvas[data-wide] .ds-pipeline__values { flex-direction: column; flex-wrap: nowrap; align-items: center; justify-content: center; margin: 0; padding: 8px 14px; }
.ds-pipeline__canvas[data-wide] .ds-pipeline__values[data-turns] { flex-direction: row; flex-wrap: wrap; min-height: 40px; box-sizing: border-box; padding: 14px; }
.ds-pipeline__values > span { box-sizing: border-box; max-width: 100%; padding: 2px 8px; border-radius: 10px; background: var(--ds-surface); box-shadow: var(--ds-shadow-card); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; outline: 1px solid transparent; }
.ds-pipeline__values em { font-style: normal; color: var(--ds-muted); }
.ds-pipeline__values > span[data-missing] { box-shadow: none; outline: 1px dashed var(--ds-placeholder); outline-offset: -1px; }
.ds-pipeline__lines { display: grid; gap: 2px; }
`;
