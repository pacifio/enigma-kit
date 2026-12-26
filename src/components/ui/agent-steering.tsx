"use client";

import { Cancel01Icon, PauseIcon, PlayIcon } from "@hugeicons/core-free-icons";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, Fold, formatClock, formatDuration, plural, STATUS, StatusGlyph, StatusTag, Style, useControllable, useGlide, useNow, useRoving, type Agent, type RunStatus, around, Rail, RailDot } from "@/kernel";
import { Button } from "./button-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Agent Steering – tell an agent something while it works: for the next step, or right now.
 * Built for this kit from specs/components/agent-steering.md.
 *
 * A note is one thing in two places. It waits under the plan and moves into the step that read it, by the same id,
 * so you can see which words changed what. The hard part is the moment between: the caller takes it out of the queue
 * and only a later event says which step has it. Until then it stays where it was and says "On its way".
 */

export type SteerNote = {
  id: string;
  text: string;
  /** How it got into its step: with the next one, or by interrupting */
  taken?: "next" | "now";
  /** When, in ms since the run started */
  takenAt?: number;
};
export type SteerStep = {
  id: string;
  title: string;
  /** Left out: queued */
  status?: RunStatus;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
  /** The notes this step has read */
  notes?: SteerNote[];
};
export type SteerStatus = Extract<RunStatus, "running" | "paused" | "done">;

export type AgentSteeringProps = {
  title: string;
  agent?: Pick<Agent, "id" | "name" | "color">;
  steps: SteerStep[];
  /**
   * Notes nobody has read yet. When the agent takes one, add it to the step's `notes` with the same id: it glides
   * there. Taking it out of the queue first is fine, the card keeps it in sight until it turns up.
   */
  queue: SteerNote[];
  status?: SteerStatus;
  /** Epoch ms. `endedAt` also stops the clock of a run that is paused */
  startedAt?: number;
  endedAt?: number;
  /** Epoch ms. Without it the card keeps its own clock while it runs */
  now?: number;
  /** Enter. Return a promise and the text stays in the field until it has arrived; if it rejects, it stays for good */
  onQueue: (text: string) => void | Promise<unknown>;
  /** Cmd or Ctrl and Enter, and "Now" on a note in the queue. Left out: there is only the queue */
  onInterrupt?: (text: string, noteId?: string) => void | Promise<unknown>;
  onRemove?: (id: string) => void | Promise<unknown>;
  onPause?: () => void;
  onResume?: () => void;
  /** The text in the field */
  draft?: string;
  defaultDraft?: string;
  onDraftChange?: (text: string) => void;
  placeholder?: string;
  /** Steps before the rest folds away around the current one */
  limit?: number;
  loading?: boolean;
  className?: string;
};

/** Notes that were in the queue once and are nowhere now, except the ones a person removed. Same words with a new id (a server's in place of your own) count as the same note */
export function missingNotes(seen: SteerNote[], queue: SteerNote[], steps: SteerStep[], removed: ReadonlySet<string>): SteerNote[] {
  const here = [...queue, ...steps.flatMap((s) => s.notes ?? [])];
  return seen.filter((n) => !removed.has(n.id) && !here.some((h) => h.id === n.id || h.text === n.text));
}

/** When a note in the queue will be read, in words */
export function whenRead(steps: SteerStep[], status: SteerStatus): string {
  if (status === "done") return "Not read: the run was over first";
  if (status === "paused") return "Read when the run goes on";
  const current = steps.find((s) => s.status === "running" || s.status === "waiting");
  return current ? `Read when “${current.title}” is done` : "Read before the next step";
}

export function AgentSteering({
  title, agent, steps, queue, status = "running", startedAt, endedAt, now: nowProp, onQueue, onInterrupt, onRemove, onPause, onResume,
  draft: draftProp, defaultDraft = "", onDraftChange, placeholder = "Steer the agent", limit = 8, loading, className,
}: AgentSteeringProps) {
  const uid = useId();
  const [draft, setDraft] = useControllable(draftProp, defaultDraft, onDraftChange);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ at: string; text: string } | null>(null);
  const [said, setSaid] = useState("");
  const [whole, setWhole] = useState(false);
  const locked = useRef(false);
  const card = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const focusNext = useRef<string | null>(null);
  const over = status === "done";
  const now = useNow(status === "running" && endedAt === undefined, 1000, nowProp);

  /* ---- No note gets lost ---- */
  const seen = useRef(new Map<string, SteerNote>());
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  for (const n of queue) seen.current.set(n.id, n);
  const missing = missingNotes([...seen.current.values()], queue, steps, removed);
  const waiting = [...queue.map((n) => ({ ...n, away: false })), ...missing.map((n) => ({ ...n, away: true }))];
  const keys = useRoving(waiting.length);
  useGlide(card);

  // Which notes have been read: said once each, never for the ones that were there from the start
  const read = useRef<Set<string> | null>(null);
  const readKey = steps.flatMap((s) => (s.notes ?? []).map((n) => n.id)).join();
  useEffect(() => {
    const all = steps.flatMap((s) => (s.notes ?? []).map((note) => ({ note, step: s.title })));
    const fresh = read.current ? all.filter((x) => !read.current!.has(x.note.id)) : [];
    read.current = new Set(all.map((x) => x.note.id));
    if (fresh.length) setSaid(fresh.length === 1 ? `“${fresh[0].note.text}” was read in “${fresh[0].step}”` : `${plural(fresh.length, "note")} were read in “${fresh[0].step}”`);
    // Only when a note arrives, not whenever the caller builds a new array
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readKey]);
  useEffect(() => {
    const to = focusNext.current;
    if (!to) return;
    focusNext.current = null;
    if (to === "field") field.current?.focus();
    else [...(card.current?.querySelectorAll<HTMLElement>("[data-note]") ?? [])].find((el) => el.dataset.note === to)?.focus();
  });

  async function act(at: string, call: () => void | Promise<unknown>, then?: () => void) {
    if (locked.current) return;
    locked.current = true;
    setError(null);
    try {
      const result = call();
      if (result instanceof Promise) {
        setBusy(at);
        await result;
      }
      then?.();
    } catch (e) {
      setError({ at, text: e instanceof Error && e.message ? e.message : "That didn't get through. Your words are still here." });
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  function send(how: "queue" | "now") {
    const text = draft.trim();
    if (!text || over || (how === "now" && !onInterrupt)) return;
    void act(how, () => (how === "queue" ? onQueue(text) : onInterrupt!(text)), () => {
      setDraft("");
      if (how === "queue") setSaid(`Queued. ${whenRead(steps, status)}`);
    });
  }
  function remove(note: SteerNote) {
    if (!onRemove) return;
    const i = waiting.findIndex((n) => n.id === note.id);
    void act(`x${note.id}`, () => onRemove(note.id), () => {
      setRemoved((r) => new Set(r).add(note.id));
      focusNext.current = (waiting[i + 1] ?? waiting[i - 1])?.id ?? "field";
      setSaid(`Removed “${note.text}”`);
    });
  }
  function onFieldKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send((e.metaKey || e.ctrlKey) && onInterrupt ? "now" : "queue");
    } else if (e.key === "Escape" && draft) {
      e.preventDefault();
      e.stopPropagation();
      setDraft("");
    }
  }

  const at = Math.max(0, steps.findIndex((s) => s.status === "running" || s.status === "waiting" || s.status === "paused"));
  const [from, to] = whole ? [0, steps.length] : around(steps.length, at, limit);
  const rows = steps.slice(from, to);
  const took = startedAt === undefined ? null : Math.max(0, (endedAt ?? now) - startedAt);
  const empty = !draft.trim();

  return (
    <section className={cx("ds-steer", className)} aria-label={title}>
      <Style name="agent-steering">{css}</Style>
      <header>
        <h3 title={title}>{title}</h3>
        {agent && <span className="ds-steer__agent"><AgentMark id={agent.id} color={agent.color} /><span>{agent.name}</span></span>}
        {status !== "running" && <StatusTag status={status} />}
        {took !== null && <span className="ds-steer__clock">{formatDuration(took, endedAt === undefined)}</span>}
        {status === "running" && onPause && <IconButton size="sm" icon={PauseIcon} label="Pause" onClick={onPause} />}
        {status === "paused" && onResume && <IconButton size="sm" icon={PlayIcon} label="Resume" onClick={onResume} />}
      </header>
      <div className="ds-steer__body" ref={card}>
        {loading && !steps.length ? (
          <Loading className="ds-steer__wait" label="Loading steps">{[58, 72, 44].map((w) => <span key={w}><Skeleton width={16} height={16} radius="50%" /><Skeleton line width={`${w}%`} style={{ flex: 1 }} /></span>)}</Loading>
        ) : (
          <Rail links={rows.slice(1).map((s, i) => ({ from: rows[i].id, to: s.id, active: !over && !!s.status && s.status !== "queued" }))}>
            {from > 0 && <button type="button" className="ds-steer__rest" onClick={() => setWhole(true)}>{from} earlier</button>}
            <ol aria-label="Plan">
              {rows.map((s) => {
                const st = s.status ?? "queued";
                return (
                  <li key={s.id} className="ds-rail__item" data-status={st} aria-current={st === "running" || st === "waiting" ? "step" : undefined}>
                    {/* Row and notes glide side by side, never one inside the other: two movements would add up */}
                    <div className="ds-steer__step" data-glide={`step-${s.id}`}>
                      <RailDot id={s.id}><StatusGlyph status={st} title={STATUS[st].label} /></RailDot>
                      <div className="ds-rail__row">
                        <span className="ds-steer__title">{s.title}</span>
                        <span className="ds-steer__time">{s.startedAt === undefined ? "" : st === "running" ? formatDuration((endedAt ?? now) - s.startedAt, true) : s.endedAt !== undefined ? formatDuration(s.endedAt - s.startedAt) : ""}</span>
                      </div>
                    </div>
                    {!!s.notes?.length && (
                      <ul className="ds-steer__notes" aria-label={`Notes read in ${s.title}`}>
                        {s.notes.map((n) => (
                          <li key={n.id} className="ds-steer__note" data-glide={`note-${n.id}`} data-landed={seen.current.has(n.id) || undefined}>
                            <span className="ds-steer__text" title={n.text}>{n.text}</span>
                            <span className="ds-steer__when">{n.taken === "now" ? "Interrupted" : "Read"}{n.takenAt !== undefined && ` at ${formatClock(n.takenAt)}`}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
            {to < steps.length && <button type="button" className="ds-steer__rest" onClick={() => setWhole(true)}>{steps.length - to} more</button>}
            {!steps.length && <p className="ds-steer__empty">No steps yet. What you write now is read before the first one.</p>}
          </Rail>
        )}
        {waiting.length > 0 && (
          <div className="ds-steer__queue">
            <p id={`${uid}when`} data-glide="when">{whenRead(steps, status)}</p>
            <ul className="ds-steer__notes" aria-labelledby={`${uid}when`}>
              {waiting.map((n, i) => {
                const { onKeyDown: roving, ...item } = keys.item(i);
                return (
                  <li
                    key={n.id} className="ds-steer__note" data-glide={`note-${n.id}`} data-note={n.id} data-waiting="" aria-label={`${n.text}${n.away ? ", on its way" : ""}`} aria-keyshortcuts={onRemove && !n.away ? "Delete" : undefined} {...item}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if ((e.key === "Delete" || e.key === "Backspace") && onRemove && !n.away) {
                        e.preventDefault();
                        remove(n);
                      } else roving(e);
                    }}
                  >
                    <span className="ds-steer__text" title={n.text}>{n.text}</span>
                    {n.away ? !over && <span className="ds-steer__when">On its way</span> : (
                      <>
                        {onInterrupt && !over && <Button size="sm" variant="ghost" aria-label={`Now: interrupt with “${n.text}”`} loading={busy === n.id} onClick={() => act(n.id, () => onInterrupt(n.text, n.id))}>Now</Button>}
                        {onRemove && <IconButton size="sm" icon={Cancel01Icon} label={`Remove “${n.text}”`} disabled={busy === `x${n.id}`} onClick={() => remove(n)} />}
                      </>
                    )}
                    {error && (error.at === n.id || error.at === `x${n.id}`) && <span className="ds-steer__error" role="alert">{error.text}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <Fold open={!over}>
        <div className="ds-steer__write">
          <TextArea ref={field} minRows={1} maxRows={6} aria-label="Steer the agent" placeholder={placeholder} value={draft} readOnly={busy === "queue" || busy === "now"} onChange={(e) => setDraft(e.target.value)} onKeyDown={onFieldKey} error={error?.at === "queue" || error?.at === "now" ? error.text : undefined} />
          <div className="ds-steer__send">
            {onInterrupt && <Button size="sm" variant="ghost" disabled={empty || busy === "queue"} loading={busy === "now"} onClick={() => send("now")}>Interrupt now<Kbd className="ds-steer__key" keys={["mod", "enter"]} aria-hidden="true" /></Button>}
            <Button size="sm" variant="secondary" disabled={empty || busy === "now"} loading={busy === "queue"} onClick={() => send("queue")}>Queue for next step<Kbd className="ds-steer__key" keys="enter" aria-hidden="true" /></Button>
          </div>
        </div>
      </Fold>
      <Announce wait={300}>{over ? `The run is done${waiting.length ? `. ${plural(waiting.length, "note")} not read` : ""}` : status === "paused" ? "Paused" : said}</Announce>
    </section>
  );
}

const css = `
.ds-steer { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-steer header { display: flex; align-items: center; gap: 10px; min-height: 24px; padding: 10px 16px; border-bottom: 0.5px solid var(--ds-border); }
.ds-steer header > button { margin-inline: -2px -4px; }
.ds-steer h3 { flex: 1; min-width: 0; margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-steer__agent { flex: none; display: flex; align-items: center; gap: 6px; color: var(--ds-muted); }
.ds-steer__clock { flex: none; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-steer__body { position: relative; }
.ds-steer__step { position: relative; }
/* The rows glide here, so the line goes with them */
.ds-steer .ds-rail .ds-wire > path:first-child { transition: d var(--ds-dur-4) var(--ds-ease); }
.ds-steer__title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-steer li[data-status="running"] .ds-steer__title { font-weight: 500; }
.ds-steer li:is([data-status="queued"], [data-status="skipped"], [data-status="stopped"]) .ds-steer__title { color: var(--ds-muted); }
.ds-steer__time { flex: none; color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* The same box in both places, so what glides looks like what was there */
.ds-steer .ds-steer__notes { list-style: none; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; margin: 0; padding: 0 8px 6px; padding-inline-start: var(--rail-text, 28px); }
.ds-steer__note { position: relative; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; min-height: 28px; box-sizing: border-box; padding: 4px 10px; border-radius: var(--ds-radius); background: var(--ds-subtle-solid); outline: none; }
.ds-steer__note[data-landed]:not([data-waiting]) { animation: ds-steer-landed 1600ms ease; }
.ds-steer__note:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-steer__text { flex: 1; min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; overflow-wrap: anywhere; }
.ds-steer__when { flex: none; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-steer__note[data-waiting] { padding-block: 2px; padding-inline-end: 4px; box-shadow: inset 0 0 0 1px var(--ds-border); }
.ds-steer__note[data-waiting] .ds-steer__when { padding-inline-end: 6px; }
.ds-steer__note[data-waiting] .ds-steer__text { padding-block: 2px; }
.ds-steer__error { flex-basis: 100%; padding-block-end: 4px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-steer__queue { padding: 8px 8px 4px; border-top: 0.5px solid var(--ds-border); }
.ds-steer__queue > p { margin: 0; padding: 0 8px 6px; padding-inline-start: 28px; color: var(--ds-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-steer__write { display: grid; gap: 8px; padding: 10px 12px; border-top: 0.5px solid var(--ds-border); }
.ds-steer__send { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
.ds-steer .ds-steer__key { margin-inline-start: 6px; }
.ds-steer__rest { all: unset; box-sizing: border-box; display: block; margin-block: 1px; margin-inline-start: 24px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-steer__rest:hover { background: var(--ds-subtle); color: var(--ds-ink); }
.ds-steer__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
.ds-steer__empty { margin: 0; padding: 18px 8px; text-align: center; color: var(--ds-muted); }
.ds-steer__wait { display: block; margin: 6px 12px; }
.ds-steer__wait > span { display: flex; align-items: center; gap: 8px; height: 32px; }
@keyframes ds-steer-landed { 0%, 40% { background: color-mix(in srgb, var(--ds-accent) 14%, var(--ds-surface)); } }
@media (pointer: coarse) { .ds-steer .ds-steer__key { display: none; } }
@container (max-width: 380px) { .ds-steer .ds-steer__key { display: none; } .ds-steer__agent > span { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-steer .ds-rail .ds-wire > path:first-child { transition: none; } .ds-steer__note[data-landed]:not([data-waiting]) { animation: none; } }
`;
