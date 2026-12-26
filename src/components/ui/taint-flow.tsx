"use client";

import { useId, useMemo, type ReactNode } from "react";
import { Announce, cx, listed, StatusTag, Style, type RunStatus } from "@/kernel";
import { AgentSequence, readSequence, type AgentSequenceProps, type SeqMessage, type SeqParticipant } from "./agent-sequence";
import { Skeleton } from "./skeleton-clean";

/*
 * Taint Flow – how far untrusted content got in a run, and which rule stopped it.
 * Built for this kit from specs/components/taint-flow.md, as a layer over agent-sequence.
 *
 * The diagram is AgentSequence itself: same rows, cards and keys. What is tainted is worked out from the order of the
 * messages. AgentSequence has no way to give one row a look of its own, so the red comes as a small style sheet per
 * diagram that names the rows by their message and by their place. Red is never alone: the tainted rows stand in a
 * dashed box with a name, bars get hatched, and a blocked line ends in a cross with the rule under it.
 */

export type TaintParticipant = SeqParticipant & {
  /** Content you don't control: a web page, a mail, a file. This is where taint begins */
  untrusted?: boolean;
};
export type TaintMessage = Omit<SeqMessage, "frame"> & {
  /** Usually left out. true: this one brings something in, though its sender is trusted. false: it was cleaned before it was sent */
  tainted?: boolean;
  /** The rule that stopped it, in one short sentence. It never arrived */
  blocked?: string;
};

export type TaintFlowProps = Pick<AgentSequenceProps, "startedAt" | "status" | "maxHeight" | "loading" | "className"> & {
  /** Left to right */
  participants: TaintParticipant[];
  /** In the order they were sent. Those from or to somebody who isn't a participant are left out */
  messages: TaintMessage[];
  /** What stops messages here */
  guard?: string;
  /** Shows Open in the card of a message */
  onOpen?: (message: TaintMessage) => void;
  title?: string;
};

export type Taint = {
  /** What every message is. `by`: the message that brought the taint in */
  marks: Map<string, { state: "clean" | "tainted" | "blocked"; by?: string }>;
  /** Agents that read it: from which message on */
  agents: Map<string, { at: string; by: string }>;
  /** Tools and people that got something tainted, in order */
  reached: string[];
  /** The messages that brought it in */
  sources: string[];
};

/**
 * Follows the messages in order. Whatever an untrusted participant sends is tainted. An agent that gets it carries it on
 * in everything it sends from then on. Tools and people don't, and a blocked message never lands. Unknown participants
 * and repeated ids are left out, as in the diagram
 */
export function spreadTaint(participants: TaintParticipant[], messages: TaintMessage[]): Taint {
  const byId = new Map(participants.map((p) => [p.id, p]));
  const out: Taint = { marks: new Map(), agents: new Map(), reached: [], sources: [] };
  for (const m of readSequence(participants, messages).rows as TaintMessage[]) {
    const [from, to] = [byId.get(m.from)!, byId.get(m.to)!];
    const carried = from.untrusted ? undefined : out.agents.get(m.from);
    const tainted = m.tainted ?? (!!from.untrusted || !!carried);
    const by = tainted ? (carried?.by ?? m.id) : undefined;
    out.marks.set(m.id, { state: m.blocked ? "blocked" : tainted ? "tainted" : "clean", by });
    if (!by) continue;
    if (by === m.id) out.sources.push(m.id);
    // One that failed on its way didn't land either
    if (m.blocked || m.status === "failed" || to.untrusted) continue;
    if ((to.kind ?? "agent") === "agent") {
      if (!out.agents.has(to.id)) out.agents.set(to.id, { at: m.id, by });
    } else if (!out.reached.includes(to.id)) out.reached.push(to.id);
  }
  return out;
}

/* AgentSequence's own measures. The test compares them with what it draws */
const [PAD, ROW, LINE] = [8, 40, 28];
/** Text for a style sheet: nothing in it can end the string or the element */
const quoted = (text: string) => `"${text.replace(/["\\<\n\r\f]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;
const HATCH = "repeating-linear-gradient(-45deg, color-mix(in srgb, var(--ds-red) 60%, var(--ds-surface)) 0 2px, color-mix(in srgb, var(--ds-red) 14%, var(--ds-surface)) 2px 4px)";
const DASHES = "repeating-linear-gradient(to bottom, var(--ds-red) 0 4px, transparent 4px 7px)";

// kernel? AgentSequence could take a look per message, then none of this would be needed
/** The rules that color one diagram. They go by a row's place, so they also hold for rows that are drawn later */
function paint(scope: string, participants: TaintParticipant[], messages: TaintMessage[], taint: Taint): string {
  const { rows, bars } = readSequence(participants, messages);
  const rowOf = new Map(rows.map((m, i) => [m.id, i]));
  const css: string[] = [];
  (rows as TaintMessage[]).forEach((m, row) => {
    const { state } = taint.marks.get(m.id)!;
    if (state === "clean") return;
    css.push(`${scope} .ds-seq__wires g[transform="translate(0 ${PAD + row * ROW})"] > .ds-wire { color: var(--ds-red) !important; }`);
    css.push(state === "blocked"
      ? `${scope} [data-message=${quoted(m.id)}]::after { content: ${quoted(m.blocked!)}; }`
      : `${scope} [data-message=${quoted(m.id)}] b { color: var(--ds-danger); }`);
  });
  participants.forEach((p, i) => {
    const since = taint.agents.get(p.id);
    // An untrusted one is where it begins, with the first thing it sends
    const first = p.untrusted ? taint.sources.find((m) => rows[rowOf.get(m)!].from === p.id) : since?.at;
    if (first === undefined && !p.untrusted) return;
    css.push(`${scope} .ds-seq__head > span:nth-of-type(${i + 1}) > .ds-seq__who { border: 1px dashed ${first === undefined ? "var(--ds-border-strong)" : "var(--ds-red)"}; }`);
    if (first === undefined) return;
    const at = rowOf.get(first)!;
    const y = PAD + at * ROW + LINE;
    css.push(`${scope} .ds-seq__life:nth-child(${i + 1}) { width: 2px; margin-inline-start: -1px; background: linear-gradient(var(--ds-border) 0 0) 50% 0 / 1px ${y}px no-repeat, ${DASHES} 0 ${y}px / 2px 100% no-repeat; }`);
    for (const b of bars) if (since && b.who === p.id && (b.to ?? Infinity) > at) css.push(`${scope} [data-bar=${quoted(b.id)}] { background: ${HATCH} 0 ${Math.max(0, (at - b.from) * ROW + 4)}px no-repeat, color-mix(in srgb, currentColor 20%, var(--ds-surface)); ${b.from >= at ? "color: var(--ds-red) !important; " : ""}}`);
  });
  return css.join("\n");
}

export function TaintFlow({ participants, messages, guard = "Guardrail", onOpen, title = "Taint flow", loading, className, ...rest }: TaintFlowProps) {
  const id = useId();
  const taint = useMemo(() => spreadTaint(participants, messages), [participants, messages]);
  const rules = useMemo(() => paint(`[data-taint=${quoted(id)}]`, participants, messages, taint), [id, participants, messages, taint]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const nameOf = (p: string) => participants.find((x) => x.id === p)?.name ?? p;
  const from = (m: string) => `“${byId.get(m)!.text}” from ${nameOf(byId.get(m)!.from)}`;

  /* The same diagram, with what it can already say: a box around the tainted rows, and blocked ones that failed */
  const rows = useMemo(() => messages.map(({ tainted: _, blocked, ...m }): SeqMessage => {
    const mark = taint.marks.get(m.id);
    const why = blocked ? `Blocked by ${guard}: ${blocked}` : mark?.state === "tainted" ? (mark.by === m.id ? "The taint came in here." : `Tainted by ${from(mark.by!)}.`) : "";
    return { ...m, ...(blocked && { status: "failed" as const }), ...(mark?.state === "tainted" && { frame: "Taint" }), detail: [why && /[.!?]$/.test(why) ? why : why && `${why}.`, m.detail].filter(Boolean).join(" ") || undefined };
  }), [messages, taint, guard, participants]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useMemo(() => participants.map(({ untrusted, ...p }): SeqParticipant => {
    const since = taint.agents.get(p.id);
    return { ...p, role: [p.role, untrusted ? "untrusted" : since && "tainted"].filter(Boolean).join(", ") || undefined };
  }), [participants, taint]);

  const count = taint.marks.size;
  const stops = [...taint.marks].filter(([, m]) => m.state === "blocked").map(([m]) => byId.get(m)!);
  const names = (ids: string[]) => listed(ids.map(nameOf));
  const verdict: [RunStatus, string] = taint.reached.length ? ["failed", "Got through"] : stops.length ? ["done", "Contained"] : taint.sources.length ? ["failed", "Tainted"] : ["done", "Clean"];
  const strong = (text: ReactNode) => <strong>{text}</strong>;
  const senders = [...new Set(taint.sources.map((m) => byId.get(m)!.from))];
  const last = stops[stops.length - 1];

  return (
    <section className={cx("ds-taint", className)} data-taint={id} aria-label={title} aria-busy={loading || undefined}>
      <Style name="taint-flow">{css}</Style>
      {/* check-ok: styles – every diagram has its own, and Style keeps only one per name */}
      <style>{rules}</style>
      <header>
        <h3>{title}</h3>
        {count > 0 && <StatusTag status={verdict[0]} label={verdict[1]} />}
      </header>
      {loading && !count ? <p className="ds-taint__sum"><Skeleton line="20px" width={240} height={10} /></p> : count > 0 && (
        <p className="ds-taint__sum">
          {senders.length ? <>Came in from {strong(names(senders))}{taint.agents.size > 0 && <>, tainted {strong(names([...taint.agents.keys()]))}</>}{taint.reached.length > 0 && <>, reached {strong(names(taint.reached))}</>}. </> : stops.length ? "" : "Nothing untrusted came in. "}
          {last && <>{guard} stopped {strong(last.text)}{stops.length > 1 && ` and ${stops.length - 1} more`}</>}
        </p>
      )}
      <AgentSequence {...rest} participants={people} messages={rows} loading={loading} onOpen={onOpen && ((m) => onOpen(byId.get(m.id)!))} />
      <Announce>{count && !loading ? [verdict[1], last && `${guard} stopped ${last.text}: ${last.blocked}`].filter(Boolean).join(". ") : ""}</Announce>
    </section>
  );
}

const css = `
.ds-taint { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); overflow: hidden; }
.ds-taint > header { display: flex; align-items: center; gap: 8px; padding: 12px 16px 0; }
.ds-taint > header > h3 { min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-taint > header > :not(h3) { flex: none; }
.ds-taint__sum { margin: 0; padding: 2px 16px 12px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-taint__sum strong { font-weight: 500; color: var(--ds-ink); }
/* One card and one title: this one's */
.ds-taint > .ds-seq { border-radius: 0; box-shadow: none; background: none; }
.ds-taint > .ds-seq > header { display: none; }
.ds-taint .ds-seq__view, .ds-taint .ds-seq__wait { border-top: 0.5px solid var(--ds-border); }
.ds-taint .ds-seq__frame { border: 1px dashed color-mix(in srgb, var(--ds-red) 60%, transparent); }
/* Never cut off, or the red would stand there without its word */
.ds-taint .ds-seq__frame > span { max-width: none !important; background: var(--ds-danger-soft); color: var(--ds-danger); }
@container (max-width: 519px) { .ds-taint .ds-seq__frame > span { padding: 0 3px; font-size: 10px; } }
/* The rule, right under the line it cut off */
.ds-taint .ds-seq__message::after { position: absolute; top: 28px; left: 50%; transform: translateX(-50%); box-sizing: border-box; max-width: 100%; padding-inline: 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: var(--ds-surface); font-size: 11px; line-height: 14px; color: var(--ds-danger); }
`;
