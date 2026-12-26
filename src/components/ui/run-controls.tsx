"use client";

import { Cancel01Icon, PencilEdit02Icon, Shield01Icon, ShieldAlertIcon, ShieldCheckIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { AgentMark, Announce, cx, formatClock, formatPercent, plural, RichText, StatusGlyph, Style, useAction, useControllable, useFollow, useCalmText, type Agent } from "@/kernel";
import { tidyAnswer } from "./ai-answer";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { DropdownMenu } from "./dropdown-menu-clean";
import { IconButton } from "./icon-button-clean";
import { Kbd } from "./kbd-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { TextArea } from "./text-area-clean";

/*
 * Run Controls – one composer for an agent that may be working: ask, stop, resume, steer, or line up what comes next.
 * Built for this kit from specs/components/run-controls.md.
 *
 * There is one main button in one place, and what it does follows from the table in runKeys(). What was hard is that
 * the state changes under people's hands: a double click on Send must not hit Stop, typing must not turn Stop into
 * something else, and a queued message that leaves while someone edits it must not take their words along.
 */

export type RunControlsStatus = "idle" | "running" | "stopped" | "failed" | "done";
export type RunMode = "chat" | "act";
export type RunPermission = "ask" | "edits" | "full";
type Result = void | Promise<unknown>;

export type RunControlsProps = {
  agent?: Pick<Agent, "id" | "name" | "color">;
  /** What was asked. Without it there is only the composer, for a page that has its own thread */
  prompt?: string;
  /** Everything received so far. Keep appending to it, also after Resume */
  answer?: string;
  status?: RunControlsStatus;
  /** What went wrong and what to do, in a sentence. Shown when failed */
  error?: string;
  /** Notes sent while it ran. `at` is how much of the answer was there, in characters */
  steers?: { at: number; text: string }[];
  /** Waiting for the run to finish, next one first */
  queue?: { id: string; text: string }[];
  /** Chat only answers. Act may change things, so only there the permission counts */
  mode?: RunMode;
  defaultMode?: RunMode;
  onModeChange?: (mode: RunMode) => void;
  permission?: RunPermission;
  defaultPermission?: RunPermission;
  onPermissionChange?: (permission: RunPermission) => void;
  /** The text in the field */
  draft?: string;
  defaultDraft?: string;
  onDraftChange?: (text: string) => void;
  /** Share of the context window in use, 0 to 1 */
  context?: number;
  /** How long the run took, in ms */
  took?: number;
  /** Every action can return a promise: it can't be sent twice then, and if it rejects, the words stay and the reason shows */
  onSend: (text: string) => Result;
  /** Enter while it runs */
  onSteer?: (text: string) => Result;
  /** Alt and Enter while it runs */
  onQueue?: (text: string) => Result;
  onQueueEdit?: (id: string, text: string) => Result;
  onUnqueue?: (id: string) => Result;
  /** Also on Escape */
  onStop?: () => Result;
  /** Goes on from the word it stopped at */
  onResume?: () => Result;
  /** Starts the same prompt over */
  onRetry?: () => Result;
  onDismiss?: () => Result;
  placeholder?: string;
  className?: string;
};

type Act = "send" | "steer" | "queue" | "stop" | "resume";
type Can = { stop?: boolean; resume?: boolean; steer?: boolean; queue?: boolean };

/**
 * What the main button and the keys do.
 *
 * | Status          | Field | Button | Enter | Alt Enter | Escape |
 * | idle, done      | text  | Send   | send  | send      |        |
 * | running         | empty | Stop   |       |           | stop   |
 * | running         | text  | Stop   | steer | queue     | stop   |
 * | stopped, failed | empty | Resume |       |           |        |
 * | stopped, failed | text  | Send   | send  | send      |        |
 *
 * While it runs the button stays Stop whatever is in the field: what stops an agent must not move or change its mind.
 */
export function runKeys(status: RunControlsStatus, text: boolean, can: Can): { button: "send" | "stop" | "resume"; enter: Act | null; altEnter: Act | null; escape: "stop" | null } {
  if (status === "running") {
    const enter = !text ? null : can.steer ? "steer" : can.queue ? "queue" : null;
    return { button: can.stop ? "stop" : "send", enter, altEnter: text && can.queue ? "queue" : enter, escape: can.stop ? "stop" : null };
  }
  const send = text ? "send" : null;
  return { button: !text && can.resume && (status === "stopped" || status === "failed") ? "resume" : "send", enter: send, altEnter: send, escape: null };
}

/** Where a note is drawn: behind the word it arrived in, and never inside bold or code, which it would break in two */
export function steerPlace(text: string, at: number): number {
  let cut = Math.min(Math.max(0, at), text.length);
  if (cut > 0 && /\S/.test(text[cut - 1])) cut += text.slice(cut).match(/^[^\s\u3000-\u9fff]*/)![0].length;
  const before = text.slice(0, cut);
  if ((before.match(/^ {0,3}```/gm)?.length ?? 0) % 2) {
    const end = text.slice(cut).match(/\n {0,3}```[^\n]*/);
    return end ? cut + end.index! + end[0].length : text.length;
  }
  for (const mark of ["`", "**"]) {
    if ((before.slice(before.lastIndexOf("\n\n") + 1).split(mark).length - 1) % 2 === 0) continue;
    const end = text.indexOf(mark, cut);
    return end < 0 ? text.length : end + mark.length;
  }
  return cut;
}

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;
/** Also right for scripts without spaces */
const countWords = (text: string) => (segmenter ? Array.from(segmenter.segment(text)).filter((s) => s.isWordLike).length : (text.match(/\S+/g)?.length ?? 0));

const PERMISSION = {
  ask: { label: "Ask first", description: "Asks before it changes anything", icon: Shield01Icon },
  edits: { label: "Edit files", description: "Changes files, asks for the rest", icon: ShieldCheckIcon },
  full: { label: "Full access", description: "Never asks, not even to delete", icon: ShieldAlertIcon },
} as const;
const glyph = (icon: typeof Shield01Icon) => <HugeiconsIcon icon={icon} size={14} strokeWidth={1.5} />;
const LABEL = { send: "Send", stop: "Stop", resume: "Resume" };
const LOST = "That didn't get through. Your words are still here.";

export function RunControls({
  agent = { id: "agent", name: "Agent" }, prompt, answer = "", status = "idle", error, steers = [], queue = [], mode: modeProp, defaultMode = "act", onModeChange,
  permission: permissionProp, defaultPermission = "ask", onPermissionChange, draft: draftProp, defaultDraft = "", onDraftChange, context, took,
  onSend, onSteer, onQueue, onQueueEdit, onUnqueue, onStop, onResume, onRetry, onDismiss, placeholder, className,
}: RunControlsProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useControllable(modeProp, defaultMode, onModeChange);
  const [permission, setPermission] = useControllable(permissionProp, defaultPermission, onPermissionChange);
  const [draft, setDraft] = useControllable(draftProp, defaultDraft, onDraftChange);
  // Two locks: while a note is still on its way, Stop has to work
  const words = useAction<"send" | "steer" | "queue">(root, field);
  const control = useAction<"stop" | "resume" | "retry" | "dismiss">(root, field);
  const running = status === "running";
  const keys = runKeys(status, !!draft.trim(), { stop: !!onStop, resume: !!onResume, steer: !!onSteer, queue: !!onQueue });

  function act(what: Act | null) {
    if (what === "stop" || what === "resume") void control.run(what, () => (what === "stop" ? onStop?.() : onResume?.()), { fallback: what === "stop" ? "It didn't stop. Try again." : "It couldn't go on. Try again." });
    else if (what && draft.trim()) {
      const send = { send: onSend, steer: onSteer, queue: onQueue }[what];
      if (send) void words.run(what, () => send(draft.trim()), { done: () => setDraft(""), fallback: LOST });
    }
  }
  function onFieldKey(e: KeyboardEvent) {
    if (e.key !== "Enter" || e.shiftKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    act(e.altKey ? keys.altEnter : keys.enter);
  }

  const full = mode === "act" && permission === "full";
  const now = PERMISSION[permission];
  return (
    <section
      ref={root} className={cx("ds-runc", className)} data-status={status} aria-label={agent.name}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented || !keys.escape) return;
        e.preventDefault();
        act(keys.escape);
      }}
    >
      <Style name="run-controls">{css}</Style>
      {prompt !== undefined && (
        <Turn {...{ agent, prompt, answer, status, error, steers, took }}>
          {onDismiss && (status === "stopped" || status === "failed") && <Button size="sm" variant="ghost" loading={control.busy === "dismiss"} onClick={() => control.run("dismiss", onDismiss)}>Dismiss</Button>}
          {onRetry && (status === "stopped" || status === "failed" || status === "done") && <Button size="sm" variant="ghost" loading={control.busy === "retry"} onClick={() => control.run("retry", onRetry, { fallback: "It couldn't start over. Try again." })}>Retry</Button>}
        </Turn>
      )}
      {queue.length > 0 && <Queue {...{ queue, running, onQueueEdit, onUnqueue, field }} onRescue={(text) => setDraft((d) => (d.trim() ? `${d}\n${text}` : text))} />}
      <div className="ds-runc__write">
        <TextArea
          ref={field} minRows={1} maxRows={8} aria-label={running ? `Tell ${agent.name} something while it works` : `Message ${agent.name}`} aria-describedby={`${uid}keys`}
          placeholder={placeholder ?? (running ? "Steer it, or queue what's next" : status === "stopped" || status === "failed" ? "Resume, or ask something else" : `Ask ${agent.name}`)}
          value={draft} readOnly={!!words.busy} onChange={(e) => (setDraft(e.target.value), words.clearError())} onKeyDown={onFieldKey} error={words.error?.text}
        />
        <p id={`${uid}keys`} hidden>{running ? [onSteer && "Enter steers it now", onQueue && `${onSteer ? "Alt and " : ""}Enter queues for after`, onStop && "Escape stops it"].filter(Boolean).join(", ") : "Enter sends"}. Shift and Enter start a new line.</p>
        <div className="ds-runc__bar">
          <SegmentedControl size="sm" variant="tray" aria-label="Mode" value={mode} onChange={setMode} options={[{ value: "chat", label: "Chat" }, { value: "act", label: "Act" }]} />
          {mode === "act" && (
            <DropdownMenu
              side="top" title="What it may do without asking" width={280}
              items={(["ask", "edits", "full"] as const).map((p) => ({ label: PERMISSION[p].label, description: PERMISSION[p].description, icon: PERMISSION[p].icon, danger: p === "full", checked: p === permission, onSelect: () => setPermission(p) }))}
              trigger={({ triggerProps }) => <Button {...triggerProps} className="ds-runc__may" size="sm" variant={full ? "destructive" : "ghost"} icon={glyph(now.icon)} aria-label={`Permissions: ${now.label}`} title={`Permissions: ${now.label}`}><span>{now.label}</span></Button>}
            />
          )}
          {context !== undefined && Number.isFinite(context) && <Context share={context} />}
          {running && (onSteer || onQueue) && (
            <span className="ds-runc__meanwhile">
              {onQueue && <Button size="sm" variant="ghost" disabled={!draft.trim() || words.busy === "steer"} loading={words.busy === "queue"} onClick={() => act("queue")}>Queue<Kbd keys={onSteer ? ["alt", "enter"] : "enter"} aria-hidden="true" /></Button>}
              {onSteer && <Button size="sm" variant="secondary" disabled={!draft.trim() || words.busy === "queue"} loading={words.busy === "steer"} onClick={() => act("steer")}>Steer<Kbd keys="enter" aria-hidden="true" /></Button>}
            </span>
          )}
          <Button
            className="ds-runc__main" size="sm" aria-keyshortcuts={keys.button === "stop" ? "Escape" : undefined} disabled={keys.button === "send" && (running || !draft.trim())}
            loading={keys.button === "send" ? words.busy === "send" : control.busy === keys.button}
            // The second click of a double click lands on what the first one turned the button into
            onClick={(e) => e.detail < 2 && act(keys.button)}
          >
            {LABEL[keys.button]}
          </Button>
        </div>
        {control.error && <p className="ds-runc__error" role="alert">{control.error.text}</p>}
      </div>
      <Announce>{[prompt === undefined && status === "idle" ? "" : { idle: "", running: "Writing", stopped: "Stopped", failed: `The answer broke off. ${error ?? ""}`, done: took === undefined ? "Done" : `Done in ${formatClock(took)}` }[status], queue.length ? `${plural(queue.length, "message")} queued` : ""].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

/** The current turn: what was asked, the answer with the notes that changed its course, and how it stands */
function Turn({ agent, prompt, answer, status, error, steers, took, children }: { agent: Pick<Agent, "id" | "name" | "color">; prompt: string; answer: string; status: RunControlsStatus; error?: string; steers: { at: number; text: string }[]; took?: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const { visible, writing } = useCalmText(body, answer, status === "running" ? "streaming" : status === "idle" ? "done" : status);
  const { following, jump } = useFollow(box, 1);
  const growing = writing || status === "stopped" || status === "failed";
  let from = 0;
  // A note further on than the screen is stands at the end until the text gets there, so it shows at once
  const cuts = [...steers].sort((a, b) => a.at - b.at).map((s) => {
    const place = steerPlace(answer, s.at);
    const to = Math.max(from, Math.min(place, visible.length));
    const part = { text: visible.slice(from, to), note: s.text, open: place >= visible.length && growing };
    from = to;
    return part;
  });
  const parts = [...cuts, { text: visible.slice(from), note: null, open: growing }];
  return (
    <div className="ds-runc__turn">
      <div className="ds-runc__scroll" ref={box} tabIndex={0} role="region" aria-label={`Answer from ${agent.name}`} aria-busy={writing}>
        <div>
          <p className="ds-runc__asked">{prompt}</p>
          <p className="ds-runc__who"><AgentMark id={agent.id} color={agent.color} working={writing} /><span title={agent.name}>{agent.name}</span></p>
          <div className="ds-runc__answer" ref={body}>
            {parts.map((p, i) => (
              <div key={i}>
                {!!p.text.trim() && <RichText text={tidyAnswer(p.text, Infinity, p.open)} streaming={p.open} code={(b) => <CodeBlock code={b.text} language={b.lang || "text"} />} />}
                {p.note !== null && <p className="ds-runc__note"><Turned /><span><span>You steered it: </span>{p.note}</span></p>}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="ds-runc__state">
        {!following && <Button className="ds-runc__jump" size="sm" variant="secondary" onClick={jump}>To the end</Button>}
        {status === "failed" && <StatusGlyph status="failed" />}
        <span data-failed={status === "failed" || undefined}>{status === "running" ? (answer ? "Writing" : "Starting") : status === "stopped" ? (visible.trim() ? `Stopped after ${plural(countWords(visible), "word")}` : "Stopped before the first word") : status === "failed" ? (error ?? "The answer broke off.") : status === "done" ? (took === undefined ? "Done" : `Done in ${formatClock(took)}`) : ""}</span>
        {children}
      </div>
    </div>
  );
}

/** What comes after this run. Each one can still be changed or taken back */
function Queue({ queue, running, onQueueEdit, onUnqueue, field, onRescue }: Pick<RunControlsProps, "onQueueEdit" | "onUnqueue"> & { queue: { id: string; text: string }[]; running: boolean; field: React.RefObject<HTMLTextAreaElement | null>; onRescue: (text: string) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const [edit, setEdit] = useState<{ id: string; text: string; was: string } | null>(null);
  const [rescued, setRescued] = useState("");
  const { busy, error, run, clearError } = useAction<string>(list, field);

  // The agent took it while it was being edited: the new words go into the field instead of nowhere
  const gone = !!edit && !queue.some((q) => q.id === edit.id);
  const rescue = useRef(onRescue);
  rescue.current = onRescue;
  useEffect(() => {
    if (!gone || !edit) return;
    if (edit.text.trim() && edit.text !== edit.was) {
      rescue.current(edit.text);
      setRescued("It was sent before your change. Your words are in the field");
    }
    setEdit(null);
    // The focus went with it, unless the person was somewhere else already
    if (document.activeElement === document.body) field.current?.focus();
  }, [gone, edit, field]);

  const back = useRef<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const editing = edit?.id;
  useEffect(() => {
    const el = input.current;
    if (editing === undefined || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const close = (id: string) => {
    setEdit(null);
    // Back to the pencil it came from, once that is there again
    back.current = id;
  };
  useEffect(() => {
    if (!back.current || edit) return;
    list.current?.querySelector<HTMLElement>(`[data-edit="${CSS.escape(back.current)}"]`)?.focus();
    back.current = null;
  });
  const save = () => {
    if (!edit || !onQueueEdit) return;
    const text = edit.text.trim();
    if (!text || text === edit.was) return close(edit.id);
    void run(`edit-${edit.id}`, () => onQueueEdit(edit.id, text), { done: () => close(edit.id), fallback: LOST });
  };
  return (
    <div className="ds-runc__queue" ref={list}>
      <p>{running ? "Next, when this is done" : "Next, once you go on"}</p>
      <ul>
        {queue.map((q) => (
          <li key={q.id}>
            {edit?.id === q.id ? (
              <>
                <TextArea
                  ref={input} minRows={1} maxRows={4} aria-label="Queued message" value={edit.text} readOnly={busy === `edit-${q.id}`} onChange={(e) => (setEdit({ ...edit, text: e.target.value }), clearError())}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === "Enter" && !e.shiftKey) (e.preventDefault(), save());
                    // Only this edit: the run goes on
                    else if (e.key === "Escape") (e.preventDefault(), e.stopPropagation(), clearError(), close(q.id));
                  }}
                />
                <Button size="sm" variant="secondary" loading={busy === `edit-${q.id}`} onClick={save}>Save</Button>
              </>
            ) : (
              <>
                <span className="ds-runc__queued" title={q.text}>{q.text}</span>
                {onQueueEdit && <IconButton size="sm" data-edit={q.id} icon={PencilEdit02Icon} label={`Edit “${q.text}”`} onClick={() => setEdit({ id: q.id, text: q.text, was: q.text })} />}
                {onUnqueue && <IconButton size="sm" icon={Cancel01Icon} label={`Remove “${q.text}”`} disabled={busy === `drop-${q.id}`} onClick={() => run(`drop-${q.id}`, () => onUnqueue(q.id))} />}
              </>
            )}
            {(error?.action === `edit-${q.id}` || error?.action === `drop-${q.id}`) && <span className="ds-runc__error" role="alert">{error.text}</span>}
          </li>
        ))}
      </ul>
      <Announce wait={300}>{rescued}</Announce>
    </div>
  );
}

function Context({ share }: { share: number }) {
  const v = Math.min(1, Math.max(0, share));
  const text = formatPercent(v);
  return (
    <span className="ds-runc__context" data-high={v >= 0.8 || undefined} role="img" aria-label={`${text} of the context in use`} title={`${text} of the context in use`}>
      <svg width={14} height={14} viewBox="0 0 14 14" fill="none" strokeWidth={2} aria-hidden="true">
        <circle cx="7" cy="7" r="5.5" stroke="var(--ds-subtle-strong)" />
        <circle cx="7" cy="7" r="5.5" stroke="currentColor" pathLength={1} strokeDasharray={`${v} 1`} transform="rotate(-90 7 7)" />
      </svg>
      <span>{text}</span>
    </span>
  );
}

const Turned = () => (
  <svg width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 3v4a3 3 0 0 0 3 3h6M10 7.5 12.5 10 10 12.5" /></svg>
);

const css = `
.ds-runc { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); }
.ds-runc p { margin: 0; }
/* One height while it writes, or the buttons below would move away from the pointer */
.ds-runc__scroll { box-sizing: border-box; height: 232px; padding: 14px 16px 8px; overflow: auto; overscroll-behavior: contain; border-radius: var(--ds-radius-lg) var(--ds-radius-lg) 0 0; }
.ds-runc__scroll:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-runc__asked { width: fit-content; max-width: 85%; box-sizing: border-box; margin-inline-start: auto !important; padding: 6px 12px; border-radius: var(--ds-radius-lg); background: var(--ds-subtle-strong); white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-runc__who { display: flex; align-items: center; gap: 8px; padding-block: 12px 4px; font-weight: 500; }
.ds-runc__who > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-runc__answer { display: grid; gap: 8px; line-height: 21px; }
.ds-runc__answer > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-runc__answer > div:empty { display: none; }
.ds-runc__note { display: flex; gap: 8px; padding: 6px 10px; border-radius: var(--ds-radius); background: var(--ds-subtle); overflow-wrap: anywhere; line-height: 20px; animation: ds-runc-rise var(--ds-dur-4) var(--ds-ease); }
.ds-runc__note > svg { flex: none; margin-top: 3px; color: var(--ds-muted); }
.ds-runc__note > span { min-width: 0; }
.ds-runc__note > span > span { color: var(--ds-muted); }
.ds-runc__state { position: relative; display: flex; align-items: center; gap: 6px; min-height: 24px; padding: 4px 12px 8px 16px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-runc__state > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-runc__state > [data-failed] { color: var(--ds-danger); }
.ds-runc__state > button { flex: none; }
.ds-runc .ds-runc__jump { position: absolute; z-index: 1; inset-block-end: calc(100% + 4px); inset-inline-start: 50%; translate: -50% 0; }
.ds-runc:dir(rtl) .ds-runc__jump { translate: 50% 0; }
.ds-runc__queue { padding: 8px 12px 8px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-runc__queue > p { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
/* Four and the top of the fifth, which says that there is more */
.ds-runc__queue ul { list-style: none; max-height: 142px; margin: 2px -9px 0; padding: 0 9px; overflow: auto; }
.ds-runc__queue li { display: flex; flex-wrap: wrap; align-items: center; gap: 0 4px; min-height: 32px; animation: ds-runc-rise var(--ds-dur-4) var(--ds-ease); }
.ds-runc__queue li > :first-child { flex: 1; min-width: 0; }
.ds-runc__queue li > .ui-tac { margin-block: 2px; margin-inline: -8px 4px; }
.ds-runc__queued { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-runc__error { flex-basis: 100%; padding-block: 2px 4px; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.ds-runc__write { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 10px 12px 12px; }
.ds-runc__turn + .ds-runc__write, .ds-runc__queue + .ds-runc__write { border-top: 0.5px solid var(--ds-border); }
.ds-runc__bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ds-runc__context { display: flex; align-items: center; gap: 6px; padding-inline: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-runc__context[data-high] { color: var(--ds-warning); }
.ds-runc__meanwhile { display: flex; gap: 6px; margin-inline-start: auto; }
.ds-runc__meanwhile .ui-kbdc { margin-inline-start: 6px; }
/* The same width for all three words, in the same place */
.ds-runc .ds-runc__main { min-width: 72px; margin-inline-start: auto; }
.ds-runc__meanwhile + .ds-runc__main { margin-inline-start: 0 !important; }
@keyframes ds-runc-rise { from { opacity: 0; transform: translateY(4px); } }
@container (max-width: 500px) {
  .ds-runc__meanwhile { order: -1; flex-basis: 100%; margin: 0; }
  .ds-runc__meanwhile > button { flex: 1; }
  .ds-runc__meanwhile + .ds-runc__main { margin-inline-start: auto !important; }
}
/* Only the icon, except for full access: that has to be read */
@container (max-width: 380px) { .ds-runc__may[data-variant="ghost"] .ui-buttonc__label, .ds-runc__context > span { display: none; } }
@media (pointer: coarse) { .ds-runc__meanwhile .ui-kbdc { display: none; } }
@media (prefers-reduced-motion: reduce) { .ds-runc :is(.ds-runc__note, .ds-runc__queue li) { animation: none; } }
`;
