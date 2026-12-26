"use client";

import { ArrowLeft01Icon, ArrowRight01Icon } from "@hugeicons/core-free-icons";
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Announce, cx, Fold, formatDate, formatAgo, plural, StatusGlyph, Style, useAction, useControllable, useGlide, useNow, useRoving, Deck, useDeck, type Agent, type Approval, type Risk, type RunStatus } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { CodeBlock } from "./code-block-clean";
import { IconButton } from "./icon-button-clean";
import { InlineDiff } from "./inline-diff";
import { ScrollArea } from "./scroll-area-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Approval Gates – every point in a run that waits for a person, one at a time, as a stack of cards.
 * Built for this kit from specs/components/approval-gates.md. The deck itself is the kernel's.
 *
 * One approval is approval-card. What is hard about several is that the next one comes up right under the finger that
 * answered the last. So the card in front is held by its id: new requests join the line behind it, one that somebody
 * else has answered stays until you go on, and a second press right after a decision does nothing.
 */

/* ---------- Approval Gates ---------- */

export type FileChange = { path: string; before: string; after: string };
export type ApprovalGate = Pick<Approval, "id" | "title" | "detail" | "status" | "preview"> & {
  agent: Pick<Agent, "id" | "name" | "color">;
  risk?: Risk;
  /** Epoch ms */
  at: number;
  /** What the tool is called with, the prompt or the message. A string can be edited as it is, anything else as JSON */
  input?: unknown;
  /** Colors a string `input` as code and sets it in the code font: "sql", "bash". Not for a message */
  language?: string;
  /** Only the part around the change, not the whole file */
  files?: FileChange[];
  /** The steps that wait for this one */
  holds?: string[];
  /** Epoch ms, once it isn't pending */
  decidedAt?: number;
  /** Who decided. Leave it out if it was decided here */
  decidedBy?: string;
};
/** Only what the person changed */
export type GateEdits = { input?: unknown; files?: FileChange[] };
export type GateDecision = { status: "approved" | "denied"; /** Epoch ms */ at: number; by: string; edits?: GateEdits };

export type ApprovalGatesProps = {
  /** Every gate of the run, oldest first. The pending ones are the stack. Keep the others in: they are the record */
  gates: ApprovalGate[];
  /** What was decided here, by gate id. A gate that comes in decided doesn't need one */
  decisions?: Record<string, GateDecision>;
  defaultDecisions?: Record<string, GateDecision>;
  onDecisionsChange?: (decisions: Record<string, GateDecision>) => void;
  /** The answer. Return a promise and the card locks until it settles; if it rejects, the request stays open and says why */
  onDecide?: (gate: ApprovalGate, decision: "approved" | "denied", edits?: GateEdits) => void | Promise<unknown>;
  /** Shows Undo on the last decision made here; set the gate back to pending if you changed it. Leave it out if the agent goes on at once */
  onUndo?: (gate: ApprovalGate) => void | Promise<unknown>;
  /** Who decides here, for the record: "Approved by you" */
  person?: string;
  /** Epoch ms. Without it the component keeps its own clock */
  now?: number;
  /** Decided rows before "Show more" */
  limit?: number;
  loading?: boolean;
  title?: string;
  className?: string;
};

const RISK = { low: { tone: "neutral", label: "Low risk" }, medium: { tone: "warning", label: "Medium risk" }, high: { tone: "danger", label: "High risk" } } as const;
const GLYPH: Record<Approval["status"], RunStatus> = { pending: "waiting", approved: "done", denied: "stopped", expired: "skipped" };
const asText = (input: unknown) => (typeof input === "string" ? input : JSON.stringify(input, null, 2));
const moment = (t: number) => formatDate(t, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** What a person made of the proposal, or undefined when they left it as it was. Throws on broken JSON */
export function editsOf(gate: Pick<ApprovalGate, "input" | "files">, draft: Readonly<Record<string, string>>): GateEdits | undefined {
  const edits: GateEdits = {};
  if (draft.input !== undefined && gate.input !== undefined && draft.input !== asText(gate.input)) edits.input = typeof gate.input === "string" ? draft.input : JSON.parse(draft.input);
  if (gate.files?.some((f) => draft[f.path] !== undefined && draft[f.path] !== f.after)) edits.files = gate.files.map((f) => ({ ...f, after: draft[f.path] ?? f.after }));
  return "input" in edits || edits.files ? edits : undefined;
}

export function ApprovalGates({ gates, decisions: given, defaultDecisions = {}, onDecisionsChange, onDecide, onUndo, person = "you", now: nowProp, limit = 4, loading, title = "Approvals", className }: ApprovalGatesProps) {
  const uid = useId();
  const [decisions, setDecisions] = useControllable(given, defaultDecisions, onDecisionsChange);
  const [drafts, setDrafts] = useState<Readonly<Record<string, Readonly<Record<string, string>>>>>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [said, setSaid] = useState("");
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const { busy, error, run, clearError } = useAction<"approved" | "denied" | "undo">(root, heading);
  const now = useNow(gates.length > 0, 30_000, nowProp);

  // Somebody else can answer the card you are reading, or it runs out. It stays in front and says so until you go on
  const reading = useRef<string | null>(null);
  const [left, setLeft] = useState<string | null>(null);
  const line = gates.filter((g) => !decisions[g.id] && (g.status === "pending" || (g.id === reading.current && g.id !== left)));
  const deck = useDeck(line.map((g) => g.id));
  reading.current = deck.front;
  const front = line[deck.place];
  const waiting = line.filter((g) => g.status === "pending").length;
  const decided = gates
    .filter((g) => !line.includes(g))
    .map((gate) => {
      const here: GateDecision | undefined = decisions[gate.id];
      return { gate, status: here ? here.status : gate.status, by: here ? here.by : gate.decidedBy, at: here ? here.at : gate.decidedAt, edits: here?.edits };
    })
    .sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const rows = all ? decided : decided.slice(0, limit);
  const undoable = decided.find((d) => decisions[d.gate.id])?.gate.id;
  const keys = useRoving(rows.length);
  useGlide(list);

  // Set by the keys that turn the deck: the focus was in the card that went, so it goes along
  const follow = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const goTo = useRef<"field" | "change" | null>(null);
  useLayoutEffect(() => {
    if (follow.current) heading.current?.focus();
    follow.current = false;
    if (goTo.current) (goTo.current === "field" ? field : change).current?.focus();
    goTo.current = null;
  });

  function step(by: number) {
    if (busy || line.length < 2) return;
    clearError();
    setInvalid(null);
    setEditing(null);
    deck.step(by);
  }
  function edit(on: boolean) {
    if (!front || busy) return;
    goTo.current = on ? "field" : "change";
    setInvalid(null);
    clearError();
    if (!on) setDrafts({ ...drafts, [front.id]: {} });
    setEditing(on ? front.id : null);
  }
  function decide(decision: "approved" | "denied", time: number) {
    if (!front || front.status !== "pending" || busy || deck.tooSoon(time)) return;
    const gate = front;
    let edits: GateEdits | undefined;
    if (decision === "approved" && editing === gate.id) {
      try {
        edits = editsOf(gate, drafts[gate.id] ?? {});
      } catch {
        setInvalid("This isn't valid JSON yet. Check quotes, commas and brackets.");
        field.current?.focus();
        return;
      }
    }
    setInvalid(null);
    run(decision, () => onDecide?.(gate, decision, edits), {
      fallback: "That didn't work. The request is still open.",
      done: () => {
        setDecisions((was) => ({ ...was, [gate.id]: { status: decision, at: now, by: person, ...(edits && { edits }) } }));
        setEditing(null);
        setSaid(`${decision === "approved" ? (edits ? "Approved with changes" : "Approved") : "Rejected"}: ${gate.title}`);
      },
    });
  }
  function undo(gate: ApprovalGate) {
    run("undo", () => onUndo?.(gate), {
      fallback: "That didn't work. The decision still stands.",
      done: () => {
        setDecisions((was) => Object.fromEntries(Object.entries(was).filter(([id]) => id !== gate.id)));
        setOpen(null);
        setSaid(`Undone: ${gate.title}`);
        deck.go(gate.id);
      },
    });
  }
  function onKeyDown(e: KeyboardEvent) {
    if (!front || e.defaultPrevented || e.nativeEvent.isComposing) return;
    const typing = (e.target as HTMLElement).matches("input, textarea");
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      // Held down, it is still the press that decided the last one
      if (e.repeat) deck.tooSoon(e.timeStamp);
      else decide("approved", e.timeStamp);
    } else if (e.key === "Escape" && editing === front.id) {
      e.preventDefault();
      edit(false);
    } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && line.length > 1) {
      e.preventDefault();
      follow.current = !busy && !(e.target as HTMLElement).closest("[data-pager]");
      step((e.key === "ArrowRight" ? 1 : -1) * (getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1));
    }
  }

  const rest = waiting ? `${plural(waiting, "request")} left` : "Nothing waits for you";
  return (
    <section ref={root} className={cx("ds-gates", className)} aria-label={title} aria-busy={loading || undefined}>
      <Style name="approval-gates">{css}</Style>
      <div onKeyDown={onKeyDown}>
        <header className="ds-gates__head">
          <h2>{title}</h2>
          {line.length > 1 && (
            <div className="ds-gates__pager" data-pager="">
              <IconButton size="sm" icon={ArrowLeft01Icon} label="Previous request" disabled={!!busy} onClick={() => step(-1)} />
              <span>{deck.place + 1} of {line.length}</span>
              <IconButton size="sm" icon={ArrowRight01Icon} label="Next request" disabled={!!busy} onClick={() => step(1)} />
            </div>
          )}
        </header>
        {loading && !gates.length ? <Outline /> : front ? (
          <Deck cards={line} front={deck.front} label={`${plural(line.length, "request")}, one at a time`}>
            {(gate, inFront) => (
              <Gate
                gate={gate} now={now} heading={inFront ? heading : undefined} id={`${uid}-${gate.id}`}
                draft={editing === gate.id ? (drafts[gate.id] ?? {}) : null} onDraft={(key, text) => (setInvalid(null), setDrafts({ ...drafts, [gate.id]: { ...drafts[gate.id], [key]: text } }))}
                invalid={inFront ? invalid : null} error={inFront && error?.action !== "undo" ? error?.text : undefined} busy={inFront && busy !== "undo" ? busy : null}
                field={inFront ? field : undefined} change={inFront ? change : undefined} onEdit={edit} onDecide={decide} onSkip={() => (setLeft(gate.id), setSaid(""), (follow.current = true))} more={line.length > 1}
              />
            )}
          </Deck>
        ) : (
          <p ref={heading} tabIndex={-1} className="ds-gates__none">
            {decided.length ? <><StatusGlyph status="done" />Nothing waits for you</> : "Nothing to approve yet. When an agent needs your go-ahead, its request shows up here."}
          </p>
        )}
      </div>
      {decided.length > 0 && (
        <section className="ds-gates__decided" aria-label="Decided">
          <h3>Decided</h3>
          <ul ref={list}>
            {rows.map(({ gate, status, by, at, edits }, i) => {
              const isOpen = open === gate.id;
              const how = status === "expired" ? "Nobody answered in time" : `${status === "approved" ? "Approved" : "Rejected"}${by ? ` by ${by}` : ""}${edits ? ", with changes" : ""}`;
              return (
                <li key={gate.id} data-glide={gate.id}>
                  <div className="ds-gates__row" data-open={isOpen || undefined}>
                    <button type="button" className="ds-gates__main" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : gate.id)} {...keys.item(i)}>
                      <StatusGlyph status={GLYPH[status]} />
                      <span className="ds-gates__text"><span>{gate.title}</span><span>{how}</span></span>
                      {at !== undefined && <time dateTime={new Date(at).toISOString()} title={moment(at)}>{formatAgo(at, now)}</time>}
                    </button>
                    {onUndo && gate.id === undoable && <Button size="sm" variant="secondary" loading={busy === "undo"} disabled={!!busy && busy !== "undo"} aria-label={`Undo: ${gate.title}`} onClick={() => undo(gate)}>Undo</Button>}
                  </div>
                  {error?.action === "undo" && gate.id === undoable && <p className="ds-gates__error" role="alert">{error.text}</p>}
                  <Fold open={isOpen}>
                    {isOpen && (
                      <div className="ds-gates__record">
                        <p>{gate.agent.name} asked{at !== undefined ? `, and it was decided on ${moment(at)}` : ""}.{gate.detail ? ` ${gate.detail}.` : ""}</p>
                        <Proposal gate={gate} edits={edits} />
                      </div>
                    )}
                  </Fold>
                </li>
              );
            })}
          </ul>
          {decided.length > limit && <div className="ds-gates__rest"><Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `Show ${decided.length - limit} more`}</Button></div>}
        </section>
      )}
      <Announce wait={300}>{[said, front?.status !== "pending" && front ? `${front.title} was answered by somebody else` : "", rest].filter(Boolean).join(". ")}</Announce>
    </section>
  );
}

/** The card in front */
function Gate({ gate, now, heading, id, draft, onDraft, invalid, error, busy, field, change, onEdit, onDecide, onSkip, more }: {
  gate: ApprovalGate; now: number; heading?: React.Ref<HTMLHeadingElement>; id: string; draft: Readonly<Record<string, string>> | null; onDraft: (key: string, text: string) => void; invalid: string | null; error?: string; busy: string | null;
  field?: React.Ref<HTMLTextAreaElement>; change?: React.Ref<HTMLButtonElement>; onEdit: (on: boolean) => void; onDecide: (decision: "approved" | "denied", time: number) => void; onSkip: () => void; more: boolean;
}) {
  const { risk, files = [] } = gate;
  const open = gate.status === "pending";
  const editing = open && !!draft;
  const code = gate.input !== undefined && (typeof gate.input !== "string" || !!gate.language);
  return (
    <article className="ds-gate" aria-labelledby={id}>
      <header className="ds-gate__head">
        <StatusGlyph status={GLYPH[gate.status]} />
        <div className="ds-gate__title">
          <h3 id={id} ref={heading} tabIndex={-1}><span className="ds-gate__quiet">{gate.agent.name} wants to: </span>{gate.title}</h3>
          <p>{open ? gate.detail : gate.status === "expired" ? "Nobody answered in time. Nothing was changed" : `${gate.status === "approved" ? "Approved" : "Rejected"} by ${gate.decidedBy ?? "somebody else"}, ${now - (gate.decidedAt ?? now) < 45_000 ? "just now" : `${formatAgo(gate.decidedAt!, now)} ago`}`}</p>
        </div>
        {open && risk && <Badge tone={RISK[risk].tone}>{RISK[risk].label}</Badge>}
      </header>
      {editing ? (
        <div className="ds-gate__edit">
          {gate.input !== undefined && (
            <TextArea
              ref={field} aria-label="Change the input" inputClassName={code ? "ds-gate__mono" : undefined} minRows={3} maxRows={12} spellCheck={!code} readOnly={!!busy} error={invalid ?? undefined}
              value={draft.input ?? asText(gate.input)} onChange={(e) => onDraft("input", e.target.value)}
            />
          )}
          {files.map((f, i) => (
            <TextArea
              key={f.path} ref={i === 0 && gate.input === undefined ? field : undefined} label={f.path} inputClassName="ds-gate__mono" minRows={3} maxRows={12} spellCheck={false} readOnly={!!busy}
              value={draft[f.path] ?? f.after} onChange={(e) => onDraft(f.path, e.target.value)}
            />
          ))}
        </div>
      ) : <Proposal gate={gate} />}
      {open && !!gate.holds?.length && <p className="ds-gate__holds"><span className="ds-gate__quiet">Waiting for this: </span>{gate.holds.join(", ")}</p>}
      {error && <p className="ds-gate__error" role="alert">{error}</p>}
      <footer className="ds-gate__foot">
        <span className="ds-gate__side">Asked {now - gate.at < 45_000 ? "just now" : `${formatAgo(gate.at, now)} ago`}</span>
        {!open ? <Button variant="secondary" onClick={onSkip}>{more ? "Next request" : "Close"}</Button> : editing ? (
          <>
            <Button key="back" variant="ghost" disabled={!!busy} onClick={() => onEdit(false)} aria-keyshortcuts="Escape">Back</Button>
            <Button key="changed" variant={risk === "high" ? "destructive" : "primary"} loading={busy === "approved"} onClick={(e) => onDecide("approved", e.timeStamp)} aria-keyshortcuts="Meta+Enter Control+Enter">Approve with changes</Button>
          </>
        ) : (
          <>
            {(gate.input !== undefined || files.length > 0) && <Button ref={change} variant="ghost" disabled={!!busy} onClick={() => onEdit(true)}>Change it</Button>}
            <Button variant="ghost" disabled={busy === "approved"} loading={busy === "denied"} onClick={(e) => onDecide("denied", e.timeStamp)}>Reject</Button>
            <Button variant={risk === "high" ? "destructive" : "primary"} disabled={busy === "denied"} loading={busy === "approved"} onClick={(e) => onDecide("approved", e.timeStamp)} aria-keyshortcuts="Meta+Enter Control+Enter">Approve</Button>
          </>
        )}
      </footer>
    </article>
  );
}

/** What exactly will happen. With `edits`, what the person made of it */
function Proposal({ gate, edits }: { gate: ApprovalGate; edits?: GateEdits }) {
  const files = edits?.files ?? gate.files ?? [];
  if (gate.input === undefined && !files.length && !gate.preview?.length) return null;
  return (
    <ScrollArea className="ds-gate__body" maxHeight={248} fade aria-label="What will happen">
      <div className="ds-gate__parts">
        {!!gate.preview?.length && <ul className="ds-gate__facts">{gate.preview.map((p) => <li key={p.id}><span>{p.label}</span>{p.meta && <span className="ds-gate__quiet">{p.meta}</span>}</li>)}</ul>}
        {gate.input !== undefined && (
          edits && "input" in edits ? <FileDiff path="What you changed" before={asText(gate.input)} after={asText(edits.input)} code={typeof gate.input !== "string" || !!gate.language} />
          : typeof gate.input !== "string" || gate.language ? <CodeBlock wrap copyable={false} code={asText(gate.input)} language={gate.language ?? "json"} />
          : <p className="ds-gate__message" dir="auto">{gate.input}</p>
        )}
        {files.map((f) => <FileDiff key={f.path} {...f} />)}
      </div>
    </ScrollArea>
  );
}

/** One changed file, word by word */ // kernel?
export const FileDiff = ({ path, before, after, code = true }: FileChange & { code?: boolean }) => (
  <figure className="ds-filediff" data-code={code || undefined}>
    <Style name="file-diff">{diffCss}</Style>
    <figcaption title={path}>{path}</figcaption>
    <InlineDiff plain readOnly original={before} suggested={after} />
  </figure>
);
const diffCss = `
.ds-filediff { margin: 0; min-width: 0; padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-filediff > figcaption { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ds-muted); font: 400 12px/16px var(--ds-font); }
/* The one who shows it scrolls, not the diff inside */
.ds-filediff .ds-idiff__text { max-height: none; padding-block: 6px 0; line-height: 20px; }
.ds-filediff[data-code] .ds-idiff__text { font: 400 12px/20px var(--ds-font-mono); }
.ds-filediff .ds-idiff :is(del, ins) { padding-block: 1px; }
`;

const Outline = () => (
  <Loading className="ds-gates__outline" label="Loading requests">
    <div className="ds-gate__head"><Skeleton width={16} height={16} radius="50%" style={{ marginTop: 2 }} /><div className="ds-gate__title"><Skeleton line width="58%" /><Skeleton line width="40%" /></div></div>
    <div className="ds-gate__body"><Skeleton height={76} radius={7} /></div>
    <div className="ds-gate__foot"><span className="ds-gate__side"><Skeleton line={16} width={84} /></span><Skeleton width={76} height={28} radius={7} /></div>
  </Loading>
);

const css = `
.ds-gates { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-gates :is(h2, h3) { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-gates p { margin: 0; overflow-wrap: anywhere; }
.ds-gates__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 28px; padding: 0 12px 8px 16px; }
.ds-gates__pager { display: flex; align-items: center; gap: 4px; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.ds-gates__none { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 52px; box-sizing: border-box; padding: 16px 24px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); color: var(--ds-muted); text-align: center; text-wrap: balance; outline: 1px solid transparent; }
.ds-gates__none:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-gates__outline { border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); }

.ds-gate__head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px; }
.ds-gate__head > .ds-glyph { margin-top: 2px; }
.ds-gate__title { flex: 1; min-width: 0; }
.ds-gate__title p { color: var(--ds-muted); }
.ds-gate h3 { overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-gate h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-gate__quiet { color: var(--ds-muted); font-weight: 400; }
/* 1px of room, or the hairline around a code block is cut off by the scroller */
.ds-gate__body { margin: -1px 15px 11px; }
.ds-gate__parts { padding: 1px; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-gate__message { padding: 8px 12px; border-radius: var(--ds-radius); background: var(--ds-subtle); white-space: pre-wrap; }
.ds-gate__facts { list-style: none; margin: 0; padding: 4px 0; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-gate__facts li { display: flex; gap: 12px; padding: 4px 12px; }
.ds-gate__facts li > :first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-gate__facts li > :last-child:not(:first-child) { white-space: nowrap; font-variant-numeric: tabular-nums; }
.ds-gate__edit { display: grid; gap: 12px; padding: 0 16px 12px; }
.ds-gate__edit .ds-gate__mono { font-family: var(--ds-font-mono); font-size: 12px; }
.ds-gate__holds { padding: 0 16px 12px; }
.ds-gate .ds-gate__error { margin: 0 16px 12px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-gate__foot { display: flex; align-items: center; gap: 6px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-gate__side { flex: 1; min-width: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }

.ds-gates__decided { margin-top: 16px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-gates__decided > h3 { display: flex; align-items: center; height: 40px; box-sizing: border-box; padding: 2px 16px 0; }
.ds-gates__decided > ul { position: relative; list-style: none; margin: 0; padding: 0 4px 4px; }
.ds-gates__row { display: flex; align-items: center; gap: 10px; min-height: 48px; padding-inline-end: 12px; border-radius: var(--ds-radius); }
.ds-gates__row:hover { background: var(--ds-subtle); }
.ds-gates__row > :not(.ds-gates__main) { flex: none; }
.ds-gates__main { all: unset; box-sizing: border-box; flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; min-height: 48px; padding-inline-start: 12px; border-radius: var(--ds-radius); cursor: pointer; }
.ds-gates__main:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-gates__text { flex: 1; min-width: 0; display: grid; }
.ds-gates__text > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* "Coder wants to: merge" becomes "Merge" once it stands alone */
.ds-gates__text > :first-child::first-letter { text-transform: uppercase; }
.ds-gates__text > :last-child { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-gates__row[data-open] .ds-gates__text > span { white-space: normal; overflow-wrap: anywhere; }
.ds-gates__row[data-open] .ds-gates__main { padding-block: 6px; }
.ds-gates time { flex: none; width: 32px; text-align: end; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-gates__record { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; padding: 2px 12px 12px 38px; }
.ds-gates__record > p { color: var(--ds-muted); }
.ds-gates__record .ds-gate__body { margin: -1px; }
.ds-gates .ds-gates__error { padding: 0 12px 10px 38px; color: var(--ds-danger); }
.ds-gates__rest { padding: 0 8px 8px; }
@container (max-width: 400px) {
  .ds-gate__foot { flex-wrap: wrap; }
  .ds-gate__side { flex-basis: 100%; padding-bottom: 6px; }
  .ds-gate__foot > :not(.ds-gate__side) { flex: 1; }
  .ds-gates__record { padding-inline-start: 12px; }
}
@media (prefers-reduced-motion: reduce) { .ds-gates__row { transition: none; } }
`;
