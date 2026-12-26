"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowRight02Icon, ArrowTurnBackwardIcon, Cancel01Icon, File01Icon } from "@hugeicons/core-free-icons";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from "react";
import { agentColor, AgentMark, Announce, cx, Fold, formatAgo, Hidden, plural, prefersReducedMotion, RichText, Style, useCalmText, useControllable, useFollow, useNow, useRoving, type Agent, type AgentMessage } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { ChatComposer } from "./chat-composer";
import { CodeBlock } from "./code-block-clean";
import { EmptyState } from "./empty-state-clean";
import { IconButton } from "./icon-button-clean";
import { ScrollArea } from "./scroll-area-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Collaboration Stream – what agents say to each other, with a person in the room.
 * Built for this kit from specs/components/collaboration-stream.md.
 *
 * In a chat of two the other side is obvious. Here every message names both, and the two things that matter in the
 * noise, a handoff and a question for you, carry a word. What was hard is that three things pull at the scroll
 * position: new messages, older ones that are added on top, and a jump to what a message answers. Only the person
 * decides which of them wins, so new ones follow only at the end, and older ones push nothing away.
 */

export type StreamFile = { id: string; name: string; /** "12 KB" */ detail?: string };
export type StreamMessage = Omit<AgentMessage, "kind"> & {
  /** From and to are agent ids, "you", or for `to` also "all". "start": one agent started the other */
  kind: AgentMessage["kind"] | "start";
  /** Still being written. Keep the id and let `text` grow */
  writing?: boolean;
  files?: StreamFile[];
  /** Shown once the message is picked */
  facts?: { label: string; value: ReactNode }[];
};
export type StreamReply = { text: string; /** The agents named with @, else the one answered, else ["all"] */ to: string[]; replyTo?: string };

export type CollaborationStreamProps = {
  agents: Agent[];
  /** In the order they were sent. Yours come from "you"; add them yourself after onSend */
  messages: StreamMessage[];
  /** What names the stream for assistive tech */
  title?: string;
  /** The agent whose messages stay while the others fade */
  agent?: string | null;
  defaultAgent?: string | null;
  onAgentChange?: (id: string | null) => void;
  /** The picked message */
  selected?: string | null;
  defaultSelected?: string | null;
  onSelectedChange?: (id: string | null) => void;
  /** Shows the composer. Resolves once the message is safe; reject, and the text stays where it is */
  onSend?: (reply: StreamReply) => unknown;
  /** Makes the files buttons */
  onOpenFile?: (file: StreamFile, message: StreamMessage) => void;
  /** Messages before "Show earlier" */
  limit?: number;
  /** Epoch ms, for the ages */
  now?: number;
  loading?: boolean;
  className?: string;
};

const YOU = "you";
const LONG = 600;

/** Questions to you that no message from you has answered yet, oldest first */
export function openQuestions(messages: readonly StreamMessage[]): StreamMessage[] {
  const answered = new Set(messages.flatMap((m) => (m.from === YOU && m.replyTo ? [m.replyTo] : [])));
  return messages.filter((m) => m.kind === "question" && m.to === YOU && !m.writing && !answered.has(m.id));
}

export function CollaborationStream({
  agents, messages, title = "Agent chat", agent: agentProp, defaultAgent = null, onAgentChange, selected: selectedProp, defaultSelected = null, onSelectedChange,
  onSend, onOpenFile, limit = 60, now: nowProp, loading, className,
}: CollaborationStreamProps) {
  const now = useNow(messages.length > 0, 30_000, nowProp);
  const [agent, setAgent] = useControllable<string | null>(agentProp, defaultAgent, onAgentChange);
  const [selected, setSelected] = useControllable<string | null>(selectedProp, defaultSelected, onSelectedChange);
  const [replyId, setReplyId] = useState<string | null>(null);
  const [shownCount, setShownCount] = useState(limit);
  const [flash, setFlash] = useState<string | null>(null);
  const [stop, setStop] = useState<string | null>(null);
  const root = useRef<HTMLElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);

  // Counted from the first one, so that new messages don't push old ones out from under a reader
  const [first, setFirst] = useState(Math.max(0, messages.length - limit));
  const from = Math.min(first, Math.max(0, messages.length - 1));
  const shown = messages.slice(from);
  const { following, unseen, jump } = useFollow(view, messages.length);
  const byId = useMemo(() => new Map(messages.map((m, i) => [m.id, { m, i }])), [messages]);
  const open = useMemo(() => openQuestions(messages), [messages]);
  const reply = replyId ? byId.get(replyId)?.m : undefined;
  const nameOf = (id: string) => (id === YOU ? "You" : id === "all" ? "Everyone" : agents.find((a) => a.id === id)?.name ?? id);
  const writers = new Set(messages.filter((m) => m.writing).map((m) => m.from));
  const markOf = (id: string) => {
    const i = agents.findIndex((a) => a.id === id);
    return <AgentMark id={id} person={id === YOU} color={agents[i]?.color ?? agentColor(Math.max(0, i))} working={writers.has(id)} />;
  };

  // Those that were there from the start don't come in
  const known = useRef<Set<string> | null>(null);
  known.current ??= new Set(messages.map((m) => m.id));

  /* ---------- The scroll position ---------- */

  const fromEnd = useRef<number | null>(null);
  const goal = useRef<string | null>(null);
  function earlier() {
    fromEnd.current = view.current ? view.current.scrollHeight - view.current.scrollTop : null;
    setFirst(Math.max(0, from - shownCount));
    setShownCount(shownCount * 2);
  }
  useLayoutEffect(() => {
    const el = view.current;
    if (!el) return;
    // Older ones came on top: what was being read stays where it is
    if (fromEnd.current !== null) el.scrollTop = el.scrollHeight - fromEnd.current;
    fromEnd.current = null;
    const row = goal.current && el.querySelector<HTMLElement>(`[data-id="${CSS.escape(goal.current)}"]`);
    if (!row) return;
    goal.current = null;
    row.focus({ preventScroll: true });
    const a = el.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    if (b.top < a.top || b.bottom > a.bottom) el.scrollTo?.({ top: el.scrollTop + b.top - a.top - Math.max(8, (a.height - b.height) / 2), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  });
  function show(id: string) {
    const at = byId.get(id);
    if (!at) return;
    if (at.i < from) setFirst(Math.max(0, at.i - 5));
    goal.current = id;
    setFlash(id);
  }

  /* ---------- Keys ---------- */

  const tabs = useRoving(agents.length, { orientation: "horizontal" });
  const pick = (id: string) => setSelected(selected === id ? null : id);
  const rows = useRoving(shown.length, { onActivate: (i) => pick(shown[i].id) });
  // The way in leads to the newest one, until somebody chose another
  const stopAt = Math.max(0, stop && shown.some((m) => m.id === stop) ? shown.findIndex((m) => m.id === stop) : shown.length - 1);

  function answer(id: string) {
    setReplyId(id);
    field.current?.focus();
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing) return;
    const inField = e.target === field.current;
    if (inField ? !reply : !selected && !agent) return;
    e.preventDefault();
    if (inField) setReplyId(null);
    else if (selected) setSelected(null);
    else setAgent(null);
  }
  function send({ text, references }: { text: string; references: string[] }) {
    const sent = replyId;
    const to = references.includes("all") ? ["all"] : references.length ? references : reply && reply.from !== YOU ? [reply.from] : ["all"];
    const after = () => {
      setReplyId((r) => (r === sent ? null : r));
      jump();
    };
    const result = onSend!({ text, to, ...(reply ? { replyTo: reply.id } : {}) });
    return result instanceof Promise ? result.then(after) : after();
  }

  const last = messages.findLast((m) => m.from !== YOU && !m.writing);
  const wasLast = useRef(last?.id);
  const said = last && last.id !== wasLast.current ? `${nameOf(last.from)} to ${nameOf(last.to)}: ${last.text.slice(0, 160)}` : "";
  return (
    <section ref={root} className={cx("ds-stream", className)} aria-label={title} data-composer={!!onSend || undefined} onKeyDown={onKeyDown}>
      <Style name="collaboration-stream">{css}</Style>
      {agents.length > 0 && (
        <header>
          <ScrollArea orientation="horizontal" fade type="scroll" className="ds-stream__tabs">
            <div role="toolbar" aria-label="Show one agent">
              {agents.map((a, i) => (
                <button key={a.id} type="button" aria-pressed={agent === a.id} {...tabs.item(i)} onClick={() => setAgent(agent === a.id ? null : a.id)}>{markOf(a.id)}<span>{a.name}</span></button>
              ))}
            </div>
          </ScrollArea>
          {open.length > 0 && <Button size="sm" variant="ghost" className="ds-stream__ask" onClick={() => show(open[0].id)}><Badge tone="warning">{plural(open.length, "question")}</Badge><Hidden> for you, go to the first</Hidden></Button>}
        </header>
      )}
      <div className="ds-stream__stage">
        <div ref={view} className="ds-stream__view" role="log" aria-live="off" aria-label="Messages">
          <div>
            {loading ? (
              <Loading className="ds-stream__wait" label="Loading the messages">{[62, 84, 48].map((w) => <div key={w}><Skeleton width={16} height={16} radius={4} /><span><Skeleton line width={140} /><Skeleton line width={`${w}%`} /></span></div>)}</Loading>
            ) : !messages.length ? (
              <EmptyState bare icon={null} title="No messages yet" text={onSend ? "The agents write here once they start. You can go first." : "The agents write here once they start."} />
            ) : null}
            {from > 0 && <div className="ds-stream__earlier"><Button size="sm" variant="ghost" onClick={earlier}>Show earlier</Button><span>{from} more</span></div>}
            {!loading && shown.map((m, i) => {
              const roving = rows.item(i);
              const quoted = m.replyTo && messages[from + i - 1]?.id !== m.replyTo ? byId.get(m.replyTo)?.m : undefined;
              return (
                <Message
                  key={m.id} message={m} mark={markOf(m.from)} from={nameOf(m.from)} to={nameOf(m.to)} age={formatAgo(m.at, now)} fresh={!known.current!.has(m.id)}
                  waiting={open.includes(m)} dim={!!agent && m.from !== agent && m.to !== agent} picked={selected === m.id} flash={flash === m.id} onFlashed={() => setFlash(null)}
                  quote={quoted && <button type="button" tabIndex={i === stopAt ? 0 : -1} className="ds-stream__quote" onClick={() => show(quoted.id)}><Hidden>Answers </Hidden>{nameOf(quoted.from)}<span>{quoted.text}</span></button>}
                  item={{ ...roving, tabIndex: i === stopAt ? 0 : -1, onFocus: () => { roving.onFocus(); setStop(m.id); } }}
                  onPick={() => pick(m.id)} onAnswer={onSend && m.from !== YOU ? () => answer(m.id) : undefined} onOpenFile={onOpenFile}
                />
              );
            })}
          </div>
        </div>
        {!following && messages.length > 0 && (
          <Button size="sm" variant="secondary" className="ds-stream__jump" onClick={() => { jump(); view.current?.querySelector<HTMLElement>("[data-id]:last-child")?.focus({ preventScroll: true }); }}>{unseen ? `${unseen} new` : "Newest"}</Button>
        )}
      </div>
      {onSend && (
        <footer>
          {reply && (
            <div className="ds-stream__reply">
              <HugeiconsIcon icon={ArrowTurnBackwardIcon} size={14} strokeWidth={1.8} aria-hidden="true" />
              <span><Hidden>Answering </Hidden>{nameOf(reply.from)}</span>
              <span>{reply.text}</span>
              <IconButton size="sm" icon={Cancel01Icon} label="Don't answer this message" onClick={() => { setReplyId(null); field.current?.focus(); }} />
            </div>
          )}
          <ChatComposer
            ref={field} onSend={send} aria-label="Message the agents" placeholder={reply ? `Answer ${nameOf(reply.from)}` : "Message the agents, @ to name one"}
            references={[...agents.map((a) => ({ id: a.id, label: a.name, hint: a.role ?? a.model, icon: markOf(a.id) })), { id: "all", label: "Everyone" }]}
          />
        </footer>
      )}
      <Announce>{said}</Announce>
    </section>
  );
}

function Message({ message: m, mark, from, to, age, fresh, waiting, dim, picked, flash, onFlashed, quote, item, onPick, onAnswer, onOpenFile }: {
  message: StreamMessage; mark: ReactNode; from: string; to: string; age: string; fresh: boolean; waiting: boolean; dim: boolean; picked: boolean; flash: boolean; onFlashed: () => void; quote: ReactNode;
  item: { tabIndex: number; ref: Ref<HTMLDivElement>; onKeyDown: (e: KeyboardEvent) => void; onFocus: () => void }; onPick: () => void; onAnswer?: () => void; onOpenFile?: CollaborationStreamProps["onOpenFile"];
}) {
  const body = useRef<HTMLDivElement>(null);
  const { visible, writing } = useCalmText(body, m.text, m.writing ? "streaming" : "done");
  // Somebody watched it being written: then it doesn't fold up under their eyes
  const watched = useRef(false);
  if (writing) watched.current = true;
  const [whole, setWhole] = useState(false);
  const long = m.kind !== "start" && m.text.length > LONG && !watched.current;
  const word = m.kind === "handoff" ? "Handoff" : waiting ? "Needs you" : m.kind === "question" ? (m.to === YOU ? "Answered" : "Question") : null;
  const stop = item.tabIndex;

  function onClick(e: MouseEvent) {
    // Selecting a passage isn't picking the message
    if ((e.target as Element).closest("button, a, .ds-stream__facts") || !document.getSelection()?.isCollapsed) return;
    onPick();
  }
  return (
    <div
      ref={item.ref} data-id={m.id} role="article" tabIndex={stop} onKeyDown={item.onKeyDown} onFocus={item.onFocus} aria-current={picked || undefined} aria-busy={writing || undefined} className="ds-stream__row" data-kind={m.kind} data-dim={dim || undefined} data-picked={picked || undefined} data-new={fresh || undefined} data-flash={flash || undefined}
      aria-label={m.kind === "start" ? `${from} started ${to}: ${m.text}` : `${from} to ${to}${word ? `, ${word}` : ""}, ${age === "now" ? "just now" : `${age} ago`}: ${writing ? "writing" : m.text.slice(0, 240)}`}
      onClick={onClick} onAnimationEnd={(e) => e.animationName === "ds-stream-flash" && onFlashed()}
    >
      {mark}
      <div className="ds-stream__main">
        {m.kind === "start" ? <p><span>{from}</span> started <span>{to}</span>{m.text && `: ${m.text}`}</p> : (
          <>
            <p className="ds-stream__who">
              <span>{from}</span><HugeiconsIcon icon={ArrowRight02Icon} size={12} strokeWidth={1.8} aria-hidden="true" /><span>{to}</span>
              {word && <Badge tone={waiting ? "warning" : "neutral"}>{word}</Badge>}
            </p>
            {quote}
            <div ref={body} dir="auto" className="ds-stream__text" data-long={(long && !whole && !picked) || undefined}>
              {visible ? <RichText text={visible} streaming={writing} code={(b) => <CodeBlock code={b.text} language={b.lang || "text"} />} /> : writing && <span className="ds-stream__quiet">Writing</span>}
            </div>
            {long && !picked && <Button size="sm" variant="ghost" className="ds-stream__whole" tabIndex={stop} aria-expanded={whole} onClick={() => setWhole(!whole)}>{whole ? "Show less" : "Show all"}</Button>}
            {!!m.files?.length && (
              <ul className="ds-stream__files" aria-label="Files">
                {m.files.map((f) => {
                  const inner = <><HugeiconsIcon icon={File01Icon} size={14} strokeWidth={1.8} aria-hidden="true" /><span>{f.name}</span>{f.detail && <span>{f.detail}</span>}</>;
                  return <li key={f.id}>{onOpenFile ? <button type="button" tabIndex={stop} onClick={() => onOpenFile(f, m)}>{inner}</button> : <div>{inner}</div>}</li>;
                })}
              </ul>
            )}
            {waiting && onAnswer && <Button size="sm" variant="secondary" className="ds-stream__answer" tabIndex={stop} onClick={onAnswer}>Answer</Button>}
          </>
        )}
        {((!waiting && onAnswer) || !!m.facts?.length) && (
          <Fold open={picked}>
            <div className="ds-stream__facts">
              {!!m.facts?.length && <dl>{m.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>}
              {!waiting && onAnswer && <Button size="sm" variant="secondary" tabIndex={stop} onClick={onAnswer}>Answer</Button>}
            </div>
          </Fold>
        )}
      </div>
      <time dateTime={new Date(m.at).toISOString()}>{age}</time>
    </div>
  );
}

const css = `
.ds-stream { container-type: inline-size; display: flex; flex-direction: column; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-stream p { margin: 0; }
.ds-stream > header { display: flex; align-items: center; gap: 4px; height: 40px; padding-inline: 6px 8px; border-bottom: 0.5px solid var(--ds-border); }
.ds-stream__tabs { flex: 1; min-width: 0; }
.ds-stream__tabs [role="toolbar"] { display: flex; gap: 2px; width: max-content; padding: 2px; }
.ds-stream__tabs button { display: flex; align-items: center; gap: 6px; height: 28px; padding: 0 8px; border: 0; border-radius: var(--ds-radius); background: none; font: 400 12px/16px var(--ds-font); color: var(--ds-muted); white-space: nowrap; cursor: pointer; }
.ds-stream__tabs button > span { max-width: 160px; overflow: hidden; text-overflow: ellipsis; }
.ds-stream__tabs button:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-stream__tabs button[aria-pressed="true"] { background: var(--ds-subtle-strong); color: var(--ds-ink); font-weight: 500; }
.ds-stream__ask { flex: none; padding-inline: 4px; }
.ds-stream__stage { position: relative; display: flex; flex-direction: column; min-height: 0; }
.ds-stream__view { box-sizing: border-box; max-height: var(--stream-height, 440px); overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
/* With a composer the height is fixed, so it never moves away from under the hands */
.ds-stream[data-composer] .ds-stream__view { height: var(--stream-height, 440px); }
.ds-stream__view > div { display: flex; flex-direction: column; box-sizing: border-box; min-height: 100%; padding: 4px; }
.ds-stream__view > div > :only-child:not(.ds-stream__row) { margin-block: auto; }
.ds-stream__row { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; gap: 0 10px; padding: 8px 12px; border-radius: var(--ds-radius); outline: none; cursor: default; transition: opacity var(--ds-dur-2) ease, background var(--ds-dur-1) ease; }
.ds-stream__row > .ds-mark { margin-top: 2px; }
.ds-stream__row > time { color: var(--ds-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ds-stream__row:hover { background: var(--ds-subtle); }
.ds-stream__row[data-picked] { background: var(--ds-subtle-strong); }
.ds-stream__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-stream__row[data-dim]:not(:focus-within) { opacity: 0.4; }
.ds-stream__row[data-new] { animation: ds-stream-in var(--ds-dur-3) ease; }
.ds-stream__row[data-flash] { animation: ds-stream-flash 1.4s ease; }
.ds-stream__who { display: flex; flex-wrap: wrap; align-items: center; gap: 0 5px; overflow-wrap: anywhere; }
.ds-stream__who > span:first-child { font-weight: 500; }
.ds-stream__who > svg { flex: none; color: var(--ds-muted); }
.ds-stream__who > svg:dir(rtl) { transform: scaleX(-1); }
.ds-stream__who > svg + span { color: var(--ds-muted); }
.ds-stream__who > span:nth-of-type(3) { margin-inline-start: 3px; }
.ds-stream__text { max-width: 62ch; overflow-wrap: anywhere; }
.ds-stream__text[data-long] { max-height: 116px; overflow: hidden; -webkit-mask-image: linear-gradient(var(--ds-ink) 76px, transparent); mask-image: linear-gradient(var(--ds-ink) 76px, transparent); }
.ds-stream__quiet { color: var(--ds-muted); }
.ds-stream__row[data-kind="start"] { align-items: start; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-stream__row[data-kind="start"] > .ds-mark { margin-top: 0; }
.ds-stream__row[data-kind="start"] > time { line-height: 16px; }
.ds-stream__row[data-kind="start"]:not([data-picked]) p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-stream__row[data-kind="start"] p > span { color: var(--ds-ink); }
.ds-stream__quote { display: flex; gap: 6px; box-sizing: border-box; max-width: 100%; margin: 2px 0 4px; padding: 0 0 0 8px; border: 0; border-inline-start: 2px solid var(--ds-border-strong); background: none; font: 400 12px/16px var(--ds-font); color: var(--ds-muted); white-space: nowrap; cursor: pointer; }
.ds-stream__quote:hover { color: var(--ds-ink); }
.ds-stream__quote > span:last-child { overflow: hidden; text-overflow: ellipsis; }
.ds-stream :is(.ds-stream__quote, .ds-stream__files button, .ds-stream__tabs button):focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-stream__files { display: flex; flex-wrap: wrap; gap: 4px; margin: 6px 0 2px; padding: 0; list-style: none; }
.ds-stream__files > li { min-width: 0; max-width: 100%; }
.ds-stream__files :is(button, div) { display: flex; align-items: center; gap: 6px; box-sizing: border-box; max-width: 100%; height: 24px; padding: 0 8px; border: 0; border-radius: var(--ds-radius-sm); background: var(--ds-subtle-strong); font: 400 12px/16px var(--ds-font); color: var(--ds-ink); white-space: nowrap; }
.ds-stream__files button { cursor: pointer; }
.ds-stream__files button:hover { background: var(--ds-subtle-strong-solid); }
.ds-stream__files svg { flex: none; color: var(--ds-muted); }
.ds-stream__files svg + span { overflow: hidden; text-overflow: ellipsis; }
.ds-stream__files svg + span + span { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-stream__row .ds-stream__answer { margin-top: 6px; }
.ds-stream__row .ds-stream__whole { margin-inline-start: -8px; }
.ds-stream__facts { display: grid; justify-items: start; gap: 8px; padding-top: 8px; }
.ds-stream__facts dl { display: grid; gap: 2px; width: 100%; margin: 0; font-size: 12px; line-height: 16px; }
.ds-stream__facts dl > div { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 8px; }
.ds-stream__facts dt { color: var(--ds-muted); }
.ds-stream__facts dd { margin: 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ds-stream__earlier { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-stream .ds-stream__jump { position: absolute; bottom: 8px; left: 50%; z-index: 2; transform: translateX(-50%); background: var(--ds-overlay); font-variant-numeric: tabular-nums; }
.ds-stream__wait > div { display: flex; gap: 10px; padding: 8px 12px; }
.ds-stream__wait > div > :first-child { flex: none; }
.ds-stream__wait > div > :last-child { flex: 1; min-width: 0; }
.ds-stream > footer { padding: 8px; border-top: 0.5px solid var(--ds-border); }
.ds-stream__reply { display: flex; align-items: center; gap: 6px; padding: 0 2px 6px 8px; font-size: 12px; line-height: 16px; white-space: nowrap; }
.ds-stream__reply > svg { flex: none; color: var(--ds-muted); }
.ds-stream__reply > span { flex: none; font-weight: 500; }
.ds-stream__reply > span + span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-weight: 400; color: var(--ds-muted); }
@keyframes ds-stream-in { from { opacity: 0; transform: translateY(4px); } }
@keyframes ds-stream-flash { 0%, 60% { background: var(--ds-accent-soft); } }
@media (pointer: coarse) { .ds-stream > header { height: 48px; } .ds-stream__tabs button { height: 40px; } .ds-stream__files :is(button, div) { height: 32px; } }
@media (prefers-reduced-motion: reduce) { .ds-stream__row, .ds-stream__row[data-new] { animation: none; transition: none; } .ds-stream__row[data-flash] { animation: ds-stream-flash 1.4s step-end; } }
`;
