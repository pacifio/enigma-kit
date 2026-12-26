"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { AgentMark, Announce, cx, Fold, formatAgo, formatDuration, Hidden, plural, StatusGlyph, Style, useControllable, useNow, type Agent, waitInWords } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";
import { TextArea } from "./text-area-clean";

/*
 * Handoff Request – a customer is waiting and the agents gave up: who, for how long, who tried what, one button.
 * Built for this kit from specs/components/handoff-request.md. Same card as approval-card, a different question.
 *
 * The hard part is that several people look at the same card. The one who is second must see who has it, whether the
 * news comes with the data or as the answer to their own click, and never "You have it" in between.
 */

export type HandoffPerson = { id: string; name: string };
export type HandoffState =
  | { status: "waiting" }
  /** `at` is epoch ms */
  | { status: "taken"; by: HandoffPerson; at: number }
  | { status: "returned"; by: HandoffPerson; at: number; note?: string };

export type HandoffRequestProps = {
  /** Who is waiting */
  customer: string;
  /** What it is about, as a sentence without a full stop: "Charged twice for order 4821" */
  topic?: string;
  /** "Live chat", "Email" */
  channel?: string;
  /** Shown as #2846 */
  ticket?: string | number;
  /** Epoch ms – when the agents asked for a person */
  waitingSince: number;
  /** How long anyone should wait at most, in ms. Past it the clock turns amber and says so */
  target?: number;
  /** In the order they tried. The last one is who handed it over */
  agents: (Pick<Agent, "id" | "name" | "color"> & {
    /** What it did, or why it stopped: "The refund is above its $50 limit" */
    tried?: string;
  })[];
  /** Agents before "2 more" */
  limit?: number;
  /** The person looking at the card */
  me: HandoffPerson;
  /** Leave it out and the card keeps track itself. With a team, give it what the server says */
  state?: HandoffState;
  defaultState?: HandoffState;
  onStateChange?: (state: HandoffState) => void;
  /**
   * Shows Take over. Return a promise and the card waits for it; if it rejects, the customer still waits and the card
   * says why. Resolve with `{ takenBy }` when a colleague was faster.
   */
  onTakeOver?: () => void | { takenBy: HandoffPerson } | Promise<unknown>;
  /** Shows Hand back, with what the person wrote for the agents */
  onHandBack?: (note: string) => void | Promise<unknown>;
  /** Epoch ms. Without it the card keeps its own clock */
  now?: number;
  /** Its outline, while the data is on its way */
  loading?: boolean;
  className?: string;
};

const FAILED = { waiting: "That didn't work. The customer is still waiting.", taken: "That didn't work. You still have the conversation." };

const ago = (at: number, now: number) => {
  const t = formatAgo(at, now);
  return t === "now" ? "just now" : `${t} ago`;
};
const fasterOne = (r: unknown) => (r && typeof r === "object" && "takenBy" in r ? (r.takenBy as HandoffPerson | undefined) : undefined);

export function HandoffRequest({ loading, className, ...props }: HandoffRequestProps) {
  return (
    <>
      <Style name="handoff-request">{css}</Style>
      {loading ? (
        <Loading className={cx("ds-handoff", className)} label="Loading a handoff">
          <div className="ds-handoff__head">
            <Skeleton width={16} height={16} radius="50%" style={{ marginTop: 2 }} />
            <div className="ds-handoff__title"><Skeleton line width="58%" /><Skeleton line width="40%" /></div>
          </div>
          <div className="ds-handoff__foot"><div className="ds-handoff__side"><Skeleton line width={88} /></div><Skeleton width={82} height={28} radius={7} /></div>
        </Loading>
      ) : <Card className={className} {...props} />}
    </>
  );
}

function Card({
  customer, topic, channel, ticket, waitingSince, target, agents, limit = 3, me, state: controlled, defaultState = { status: "waiting" }, onStateChange,
  onTakeOver, onHandBack, now: nowProp, className,
}: Omit<HandoffRequestProps, "loading">) {
  const uid = useId();
  const [state, setState] = useControllable<HandoffState>(controlled, defaultState, onStateChange);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ during: HandoffState["status"]; text: string } | null>(null);
  const [note, setNote] = useState("");
  const [all, setAll] = useState(false);
  // A ref, not state: two clicks in the same frame must not both get through
  const locked = useRef(false);
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const mine = state.status === "taken" && state.by.id === me.id;
  const open = state.status === "waiting" || mine;
  // What folds away keeps showing how it was, so nothing jumps while it goes
  const before = useRef({ waiting: !mine, since: waitingSince });
  if (open) before.current = { waiting: !mine, since: mine ? state.at : waitingSince };
  const { waiting, since } = before.current;
  const now = useNow(true, open ? 1000 : 30_000, nowProp);
  const clock = useRef(now);
  clock.current = now;
  useKeepFocus(open, root, heading);

  const length = Math.max(0, now - since);
  const handler = waiting ? onTakeOver : onHandBack;
  const late = open && waiting && target !== undefined && length >= target;

  async function act() {
    if (locked.current || !open || !handler) return;
    const during = state.status;
    locked.current = true;
    setError(null);
    try {
      let result: unknown = waiting ? onTakeOver?.() : onHandBack?.(note.trim());
      if (result instanceof Promise) {
        setBusy(true);
        result = await result;
      }
      const by = fasterOne(result) ?? me;
      // Asks for the state as it is now: a colleague's name may have arrived with the data in the meantime
      if (during === "waiting") {
        setNote("");
        setState((was) => (was.status === "waiting" ? { status: "taken", by, at: clock.current } : was));
      } else setState((was) => (was.status === "taken" && was.by.id === me.id ? { status: "returned", by: me, at: clock.current, note: note.trim() || undefined } : was));
    } catch (e) {
      setError({ during, text: e instanceof Error && e.message ? e.message : FAILED[during as "waiting" | "taken"] });
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.defaultPrevented || e.repeat || e.nativeEvent.isComposing || e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
    e.preventDefault();
    act();
  }

  const who = state.status === "waiting" ? "" : state.by.id === me.id ? "You" : state.by.name;
  const settled = state.status === "taken" ? `${who} took over` : state.status === "returned" ? `${who} handed it back to the agents` : "";
  const shown = all ? agents : agents.slice(0, limit);
  const asked = agents.length ? `${agents.at(-1)!.name} handed over: ` : "Needs a person: ";
  return (
    <section ref={root} className={cx("ds-handoff", className)} data-status={state.status} aria-labelledby={`${uid}-t`} onKeyDown={onKeyDown}>
      <header className="ds-handoff__head">
        {state.status === "taken" ? <AgentMark id={state.by.id} person /> : <StatusGlyph status={open ? "waiting" : "done"} />}
        <div className="ds-handoff__title">
          <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>
            <span className="ds-handoff__quiet">{asked}</span>
            {customer}
            {ticket !== undefined && <span className="ds-handoff__quiet"> <Hidden>Ticket </Hidden>#{ticket}</span>}
          </h3>
          <p>{state.status === "waiting" || mine ? topic : `${settled} ${ago(state.at, now)}`}</p>
          {state.status === "returned" && state.note && <p className="ds-handoff__note">“{state.note}”</p>}
        </div>
        {open && channel && <Badge>{channel}</Badge>}
      </header>

      <Fold open={open}>
        {!!agents.length && (
          <div className="ds-handoff__tried">
            <ul aria-label="Agents that tried">
              {shown.map((a) => (
                <li key={a.id}>
                  <AgentMark id={a.id} color={a.color} />
                  <span>{a.name}{a.tried && <span className="ds-handoff__quiet">{` ${a.tried}`}</span>}</span>
                </li>
              ))}
            </ul>
            {agents.length > limit && <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `${agents.length - limit} more`}</Button>}
          </div>
        )}
        <Fold open={!waiting && !!onHandBack}>
          <div className="ds-handoff__write">
            <TextArea label="Note for the agents" optional minRows={2} maxRows={6} value={note} onChange={(e) => setNote(e.target.value)} readOnly={busy} placeholder="What you agreed, and what is left to do" />
          </div>
        </Fold>
        {open && error?.during === state.status && <p className="ds-handoff__error" role="alert">{error.text}</p>}
        <footer className="ds-handoff__foot">
          <div className="ds-handoff__side" data-late={late || undefined}>
            {/* The ticking clock is for the eyes, the sentence for the ears */}
            <span aria-hidden="true">{waiting ? "Waiting" : "With you"} {formatDuration(length, true)}{late && `, target ${waitInWords(target)}`}</span>
            <Hidden>{`${waiting ? "Waiting" : "With you"} for ${waitInWords(length)}${late ? `, the target is ${waitInWords(target)}` : ""}`}</Hidden>
          </div>
          {/* One button for both, so the focus stays on it. The second half of a double click must not hand back at once */}
          {handler && (
            <Button variant={waiting ? "primary" : "secondary"} loading={busy} aria-keyshortcuts="Meta+Enter Control+Enter" onClick={(e) => (waiting || e.detail < 2) && act()}>
              {waiting ? "Take over" : "Hand back"}
            </Button>
          )}
        </footer>
      </Fold>
      <Announce>{settled ? `${customer}: ${settled}` : late ? `${customer} has waited longer than ${waitInWords(target)}` : `${customer} needs a person`}</Announce>
    </section>
  );
}

/** What folds away can't keep the focus. If it was in there, the title takes it instead of the page losing it */ // kernel?
function useKeepFocus(open: boolean, root: RefObject<HTMLElement | null>, heading: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const at = document.activeElement;
    if (!open && at && root.current?.contains(at) && at.closest(".ds-fold")) heading.current?.focus();
  }, [open, root, heading]);
}

const css = `
.ds-handoff {
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); outline: 1px solid transparent;
  border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); container-type: inline-size;
}
.ds-handoff__head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px; }
.ds-handoff__head > svg { margin-top: 2px; }
.ds-handoff__title { flex: 1; min-width: 0; }
.ds-handoff h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-handoff h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-handoff__quiet { color: var(--ds-muted); font-weight: 400; }
.ds-handoff p { margin: 0; overflow-wrap: anywhere; }
.ds-handoff__title p { color: var(--ds-muted); }
.ds-handoff .ds-handoff__note { margin-top: 4px; color: var(--ds-ink); white-space: pre-line; }
.ds-handoff__tried { margin: 0 16px 12px; padding: 4px 0; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-handoff__tried ul { list-style: none; margin: 0; padding: 0; }
.ds-handoff__tried li { display: flex; gap: 8px; padding: 4px 12px; }
.ds-handoff__tried li > svg { margin-top: 2px; }
.ds-handoff__tried li > span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-handoff__tried > button { margin: 0 4px; }
.ds-handoff__write { padding: 0 16px 12px; }
.ds-handoff .ds-handoff__error { margin: 0 16px 12px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-handoff__foot { display: flex; align-items: center; gap: 6px; min-height: 28px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-handoff__side { flex: 1; min-width: 0; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-handoff__side[data-late] { color: var(--ds-warning); }
`;
