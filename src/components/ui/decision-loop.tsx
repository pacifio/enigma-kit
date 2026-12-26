"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { FlashIcon, Mail01Icon, PauseIcon, PlayIcon, SecurityCheckIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark, Announce, AutoNext, cx, DiagramHead, formatPercent, Hidden, loopRoutes, LoopWires, NODE_INDENT, NodeCard, NodeDetails, NodeMeta, NodeMore, prefersReducedMotion, StatusGlyph, StatusTag, Style, useAutoplay, useControllable, useNodeBoxes, useSize, WireLabel, Wires, type Agent, type WireLink } from "@/kernel";
import { Avatar } from "./avatar-clean";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { NumberInput } from "./number-input-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Decision Loop – how a model's decision becomes an action: the event, the model's choice, plain rules, then the
 * action or a person, and what came of it back to the model.
 * Built for this kit from specs/components/decision-loop.md.
 *
 * Nothing about the outcome is stored. The state is only which event and how many beats of it have been shown;
 * `judge` says the rest. So stepping by hand, playing, and moving the threshold halfway can't disagree. The first rule
 * that doesn't hold decides, the ones after it were never asked and don't pretend to have an answer.
 */

export type LoopEvent = {
  id: string;
  title: string;
  text?: string;
  /** Where it came from: "Mail" */
  source?: string;
  fields?: { label: string; value: string }[];
  /** What the model picked, the id of an action, and how sure it was of each, 0 to 1 */
  decision: { choice: string; scores: Record<string, number> };
  /** Whether that turned out right. Leave it out until it is known */
  outcome?: "right" | "wrong";
};
export type LoopRule = {
  id: string;
  /** The way it reads in the code: "amount <= 50" */
  code: string;
  /** What it is for: "Bigger refunds go to a person" */
  why?: string;
  /** Decides. If it throws, the rule doesn't hold */
  test: (event: LoopEvent) => boolean;
};
export type LoopAction = { id: string; name: string; /** Through which tool */ via?: string; /** 16px */ icon?: ReactNode };

export type DecisionLoopProps = {
  /** One after the other, then from the start */
  events: LoopEvent[];
  actions: LoopAction[];
  /** Asked in this order, after the threshold */
  rules?: LoopRule[];
  model: Pick<Agent, "id" | "name" | "model" | "color">;
  /** Decides when a rule doesn't hold */
  person: { name: string; avatar?: string };
  /** How sure the model has to be to act alone, 0 to 1 */
  threshold?: number;
  defaultThreshold?: number;
  onThresholdChange?: (threshold: number) => void;
  /** Goes on by itself, and stands still while someone points at it. Never with reduced motion */
  autoPlay?: boolean;
  /** Ms per beat, 2000 at least */
  interval?: number;
  title?: string;
  loading?: boolean;
  className?: string;
};

export type Verdict = {
  /** The threshold first, then each rule. undefined was never asked */
  held: (boolean | undefined)[];
  /** The rule that stopped it */
  stop?: { code: string; why?: string };
  /** The action it goes to, or null for the person */
  to: string | null;
};
const percent = (v: number) => Math.round(v * 100);
/** What becomes of an event. The first rule that doesn't hold decides */
export function judge(event: LoopEvent, actions: { id: string }[], rules: LoopRule[], threshold: number): Verdict {
  const sure = event.decision.scores[event.decision.choice] ?? 0;
  const asked: { code: string; why?: string; test: () => boolean }[] = [
    { code: `sure >= ${percent(threshold)}%`, why: `It is only ${formatPercent(sure)} sure`, test: () => sure >= threshold },
    ...rules.map((r) => ({ ...r, test: () => r.test(event) })),
  ];
  const held: Verdict["held"] = asked.map(() => undefined);
  for (const [i, rule] of asked.entries()) {
    try {
      held[i] = !!rule.test();
    } catch {
      held[i] = false;
    }
    if (!held[i]) return { held, stop: rule, to: null };
  }
  if (!actions.some((a) => a.id === event.decision.choice)) return { held, stop: { code: event.decision.choice, why: "There is no such action" }, to: null };
  return { held, to: event.decision.choice };
}

export type Beat = "arrive" | "decide" | "check" | "route" | "done";
/** What is shown one after the other: a beat per rule that was asked */
export const beatsOf = (v: Verdict): Beat[] => ["arrive", "decide", ...v.held.filter((h) => h !== undefined).map(() => "check" as const), "route", "done"];

/** `beat` counts from 0; `turn` counts the events, so one that comes again is a new one */
export type LoopState = { id: string; beat: number; turn: number };
/** One beat on, or to the next event after the last one */
export function stepLoop(state: LoopState, events: LoopEvent[], verdictOf: (e: LoopEvent) => Verdict): LoopState {
  const at = events.findIndex((e) => e.id === state.id);
  if (at >= 0 && state.beat < beatsOf(verdictOf(events[at])).length - 1) return { ...state, beat: state.beat + 1 };
  return { id: events[(at + 1) % events.length]?.id ?? "", beat: 0, turn: state.turn + 1 };
}

/** Narrower than this the three columns don't fit */
const WIDE = 660;
/** Actions shown at once. Those that an event leads to stay visible */
const FEW = 4;
const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const END = Infinity;

export function DecisionLoop({ events, actions, rules = [], model, person, threshold: thresholdProp, defaultThreshold = 0.85, onThresholdChange, autoPlay = true, interval = 2000, title = "Decision loop", loading, className }: DecisionLoopProps) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const wide = width >= WIDE;
  const [threshold, setThreshold] = useControllable(thresholdProp, defaultThreshold, onThresholdChange);
  const auto = useAutoplay(autoPlay && events.length > 0);
  // Standing still it shows the whole story of the first event, not its first moment
  const [state, setState] = useState<LoopState>(() => ({ id: events[0]?.id ?? "", beat: autoPlay && !prefersReducedMotion() ? 0 : END, turn: 0 }));
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);

  const verdictOf = (e: LoopEvent) => judge(e, actions, rules, threshold);
  const at = Math.max(0, events.findIndex((e) => e.id === state.id));
  const event = events[at] as LoopEvent | undefined;
  const verdict = event && verdictOf(event);
  const beats = verdict ? beatsOf(verdict) : [];
  // The threshold may have moved and left fewer beats
  const n = Math.min(state.beat, beats.length - 1);
  const beat = beats[n];
  const last = n >= beats.length - 1;
  const next = () => event && setState(stepLoop({ id: event.id, beat: n, turn: state.turn }, events, verdictOf));

  const decided = n >= 1;
  const checked = Math.max(0, Math.min(n, beats.length - 3) - 1);
  const routed = beat === "route" || beat === "done";
  const done = beat === "done";
  const action = actions.find((a) => a.id === verdict?.to);
  const choice = actions.find((a) => a.id === event?.decision.choice)?.name ?? event?.decision.choice ?? "";
  const stopped = routed ? verdict?.stop : undefined;

  // Every action that an event of the list leads to, so none comes and goes while it plays
  const used = useMemo(() => new Set(events.map((e) => e.decision.choice)), [events]);
  const shown = all || actions.length <= FEW + 1 ? actions : actions.filter((a, i) => i < FEW || used.has(a.id));

  /* ---- Wires ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${!event}|${loading}|${shown.map((a) => a.id).join("\n")}|${rules.length}`);
  const across: WireLink[] = [
    { id: "ask", from: "model", to: "rules", active: decided },
    ...shown.map((a): WireLink => ({ id: `to ${a.id}`, from: "rules", to: `to ${a.id}`, active: routed && a.id === verdict?.to })),
    { id: "to person", from: "rules", to: "person", status: routed && verdict?.to === null ? "waiting" : "done" },
  ];
  const turn = `${state.turn} ${event?.id}`;
  const lights = [...(decided ? [{ id: `${turn} ask`, through: ["model", "rules"] }] : []), ...(routed ? [{ id: `${turn} out`, through: ["rules", verdict?.to ? `to ${verdict.to}` : "person"] }] : [])];
  const { routes, depth } = useMemo(() => loopRoutes(boxes, [{ id: "learn", from: "exits", to: "model" }], { label: { width: 96, height: 20 } }), [boxes]);
  const back = routes.get("learn");
  const learnt = !event?.outcome ? "Not known yet" : event.outcome === "right" ? "It was right" : "It was wrong";
  const known = events.slice(0, at + (done ? 1 : 0)).filter((e) => e.outcome);
  const right = known.filter((e) => e.outcome === "right").length;

  const said = !event || !done ? "" : `${event.title}: ${choice}, ${formatPercent(event.decision.scores[event.decision.choice] ?? 0)} sure. ${verdict?.stop ? `Stopped by ${verdict.stop.code}, ${person.name} decides` : `Goes to ${action?.name}`}`;
  const bones = !!loading && !events.length;
  const ruleRow = (i: number, code: ReactNode, key: string) => {
    const held = i < checked ? verdict?.held[i] : undefined;
    // Asked, or still to come: only what a rule before it made needless is quiet
    const never = routed && verdict?.held[i] === undefined;
    return (
      <li key={key} data-never={never || undefined} data-held={held}>
        <StatusGlyph status={held === undefined ? "queued" : held ? "done" : "failed"} title={held === undefined ? (never ? "Not checked" : "Still to check") : held ? "Holds" : "Doesn't hold"} />
        {code}
      </li>
    );
  };

  return (
    <section className={cx("ds-dloop", className)} ref={root} aria-label={title} aria-busy={loading || undefined} {...auto.hold}>
      <Style name="decision-loop">{css}</Style>
      <DiagramHead title={title} summary={events.length > 1 ? `Event ${at + 1} of ${events.length}` : ""}>
        {event && (
          <span className="ds-dloop__play">
            {auto.moves && <IconButton size="sm" icon={auto.paused ? PlayIcon : PauseIcon} label={auto.paused ? "Play" : "Pause"} onClick={auto.toggle} />}
            <Button size="sm" variant="secondary" onClick={() => { if (auto.moves && !auto.paused) auto.toggle(); next(); }}>{!last ? "Next step" : events.length > 1 ? "Next event" : "Again"}</Button>
          </span>
        )}
      </DiagramHead>
      {!event && !bones ? <p className="ds-diagram__none">No events yet. Each one shows up here with what the model picks and the rules it has to pass.</p> : (
        <div className="ds-dloop__canvas" ref={canvas} data-wide={wide || undefined} style={wide ? { paddingBottom: depth } : undefined}>
          {wide && (
            <>
              <Wires boxes={boxes} axis="down" links={[{ id: "in", from: "event", to: "model", active: !bones }]} lights={bones ? [] : [{ id: turn, through: ["event", "model"] }]} />
              <Wires boxes={boxes} axis="right" links={bones ? across.map((l) => ({ ...l, active: false, status: "done" })) : across} lights={lights} />
              {back && !bones && <LoopWires wires={[{ ...back, id: "learn", active: done && !!event?.outcome, dashed: !done || !event?.outcome, event: done && event?.outcome ? turn : undefined }]} />}
            </>
          )}
          <div className="ds-dloop__column">
            {!event ? <NodeCard node="event" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={96} height={10} />} line={<Skeleton line="16px" width={150} height={8} />} /> : (
              <NodeCard as="button" node="event" className="ds-dloop__event" open={open} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)} lead={icon(Mail01Icon)} name={event.title} aside={event.source} line={event.text ?? event.fields?.map((f) => `${f.label}: ${f.value}`).join(", ")} />
            )}
            <NodeCard node="model" lead={<AgentMark id={model.id} color={model.color} working={beat === "arrive" && !bones} />} name={model.name} aside={model.model} line={bones ? "Waits for events" : decided ? `Picks “${choice}”` : "Reads the event"}>
              <ul className="ds-dloop__scores" aria-label="How sure it is of each action">
                {shown.map((a) => {
                  const score = decided ? event?.decision.scores[a.id] : undefined;
                  return (
                    <li key={a.id} data-chosen={(decided && a.id === event?.decision.choice) || undefined}>
                      <span title={a.name}>{a.name}</span>
                      <i aria-hidden="true"><b style={{ transform: `scaleX(${Math.min(1, Math.max(0, score ?? 0))})` }} /></i>
                      <em>{score === undefined ? "–" : formatPercent(score)}</em>
                    </li>
                  );
                })}
              </ul>
              {events.some((e) => e.outcome) && <NodeMeta><span>{known.length ? `Right in ${right} of ${known.length}` : "None judged yet"}</span></NodeMeta>}
            </NodeCard>
          </div>
          <NodeCard node="rules" className="ds-dloop__rules" role="group" aria-label="Rules" lead={icon(SecurityCheckIcon)} name="Rules">
            <ol>
              {ruleRow(0, (
                <span className="ds-dloop__sure"><code>{"sure >="}</code>
                  <NumberInput size="sm" aria-label="How sure the model has to be" value={percent(threshold)} min={0} max={100} step={5} unit="%" locale="en-US" onValueChange={(v) => v !== null && setThreshold(v / 100)} />
                </span>
              ), "threshold")}
              {rules.map((r, i) => ruleRow(i + 1, <code>{r.code}</code>, r.id))}
            </ol>
          </NodeCard>
          <div className="ds-dloop__column" data-node="exits">
            <ul aria-label="Where it can go">
              {shown.map((a) => {
                const on = routed && a.id === verdict?.to;
                return <li key={a.id}><NodeCard node={`to ${a.id}`} near={on} aria-current={on || undefined} lead={a.icon ?? icon(FlashIcon)} name={a.name} aside={a.via} end={on ? <><StatusGlyph status="done" /><Hidden>Goes here</Hidden></> : undefined} /></li>;
              })}
              {/* Before the person, who stays the last way out */}
              {actions.length > shown.length && <li><NodeMore onClick={() => setAll(true)}>{`${actions.length - shown.length} more`}</NodeMore></li>}
              <li>
                <NodeCard node="person" className="ds-dloop__person" data-on={stopped ? "" : undefined} aria-current={stopped ? true : undefined} lead={<Avatar name={person.name} src={person.avatar} size={20} aria-hidden />} name={person.name} end={stopped ? <StatusTag status="waiting" /> : undefined}
                  line={stopped ? <>Stopped by <code>{stopped.code}</code>{stopped.why && `. ${stopped.why}`}</> : "Decides when a rule doesn't hold"} />
              </li>
            </ul>
          </div>
          {/* What came of it goes back to the model: on the way back, or as a last line in the list */}
          {event && (wide ? back && <WireLabel at={back.label} muted={!done || !event.outcome} tone={done && event.outcome === "wrong" ? "failed" : done && event.outcome ? "active" : undefined}>{done ? learnt : "Learns from it"}</WireLabel>
            : <p className="ds-dloop__learnt">{done ? learnt : "What comes of it goes back to the model."}</p>)}
        </div>
      )}
      <NodeDetails title={event?.title ?? ""} note={event?.source} open={open && !!event} onClose={() => setOpen(false)} anchor={{ get current() { return canvas.current?.querySelector<HTMLElement>("[data-node=event]") ?? null; } }} rows={event && [...(event.text ? [{ label: "Text", value: event.text }] : []), ...(event.fields ?? [])]} />
      {/* A tick draws nothing here. An open popup is somebody reading */}
      <AutoNext on={auto.playing && !open} id={`${turn} ${n}`} every={interval} onNext={next} />
      <Announce>{said}</Announce>
    </section>
  );
}

const css = `
.ds-dloop { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-dloop__play { display: flex; align-items: center; gap: 4px; align-self: center; }
.ds-dloop__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; max-width: 480px; }
.ds-dloop__canvas[data-wide] { grid-template-columns: repeat(3, minmax(0, 220px)); justify-content: space-between; align-items: center; max-width: none; }
.ds-dloop__column { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.ds-dloop__canvas[data-wide] > .ds-dloop__column:not([data-node]) { gap: 36px; }
.ds-dloop__canvas:not([data-wide]) > .ds-dloop__column[data-node] { margin-inline-start: ${NODE_INDENT}px; }
.ds-dloop__column > ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-dloop .ds-node { transition: box-shadow var(--ds-dur-2) ease; }
/* Room for two lines, so the next event moves nothing */
.ds-dloop__event .ds-node__line { min-height: 32px; }
.ds-dloop__scores { list-style: none; margin: 6px 0 0; padding: 0; display: grid; gap: 4px; font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-dloop__scores li { display: flex; align-items: center; gap: 8px; }
.ds-dloop__scores li > span { flex: 0 0 72px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-dloop__scores li > i { flex: 1; height: 3px; border-radius: 2px; background: var(--ds-subtle-strong); overflow: hidden; }
.ds-dloop__scores i > b { display: block; height: 100%; border-radius: 2px; background: var(--ds-slate); transform-origin: 0 50%; transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-dloop__scores:dir(rtl) i > b { transform-origin: 100% 50%; }
.ds-dloop__scores li > em { flex: none; width: 28px; text-align: end; font-style: normal; font-variant-numeric: tabular-nums; }
.ds-dloop__scores [data-chosen] { color: var(--ds-ink); }
.ds-dloop__scores [data-chosen] i > b { background: var(--ds-accent); }
.ds-dloop__rules > ol { list-style: none; margin: 6px 0 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.ds-dloop__rules li { display: flex; align-items: flex-start; gap: 8px; padding: 2px 0; }
.ds-dloop__rules li > .ds-glyph { margin-top: 0; }
.ds-dloop code { font: 400 12px/16px var(--ds-font-mono); overflow-wrap: anywhere; }
.ds-dloop__sure { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ds-dloop__sure > code { flex: none; }
.ds-dloop__rules li:first-child { align-items: center; }
.ds-dloop__rules [data-never] > code, .ds-dloop__rules [data-never] .ds-dloop__sure > code { color: var(--ds-muted); }
/* What held is no news. What didn't has the color of where it leads */
.ds-dloop__rules [data-held="true"] > .ds-glyph { color: var(--ds-muted) !important; }
.ds-dloop__rules [data-held="false"] > .ds-glyph { color: var(--ds-orange) !important; }
.ds-dloop__person > .ds-node__who > .ds-node__lead { width: 20px; height: 20px; }
.ds-dloop .ds-dloop__person .ds-node__line { display: block; overflow: visible; min-height: 32px; }
.ds-dloop__column .ds-nodemore { margin-top: 0; }
.ds-dloop .ds-dloop__person[data-on] { box-shadow: 0 0 0 1px var(--ds-orange); }
.ds-dloop__person code { color: var(--ds-ink); }
.ds-dloop__learnt { margin: 4px 0 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
@media (prefers-reduced-motion: reduce) { .ds-dloop .ds-node, .ds-dloop__scores i > b { transition: none; } }
`;
