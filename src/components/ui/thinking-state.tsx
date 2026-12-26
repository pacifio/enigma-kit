"use client";

import { useId, useRef, useState } from "react";
import { Announce, Chevron, cx, Fold, formatDuration, Hidden, STATUS, StatusGlyph, Style, useNow, type RunStatus, around, Rail, RailDot } from "@/kernel";
import { Badge } from "./badge-clean";
import { ThinkingLoader } from "./thinking-loader-clean";
import { Tooltip } from "./tooltip-clean";

/*
 * Thinking State – what the model does while people wait for the answer.
 * Built for this kit from specs/components/thinking-state.md. The idea of one header for every kind of step comes
 * from Beautiful UI's Thinking (MIT); its script of made-up steps does not.
 *
 * It shows what the backend reported and nothing else: no filler, no step before it has begun. The hard part is the
 * end. The answer appears right below, so a panel that glides shut would drag the first words up the page. When it
 * folds by itself it does so in one frame; only a person's own click is animated.
 */

export type ThinkingSource = {
  id: string;
  /** Short: the domain or the file */
  label: string;
  /** Opens in a new tab. Anything but http(s) is shown without a link */
  href?: string;
  /** The page's title, in the tooltip of a link */
  title?: string;
};
export type ThinkingStep = {
  id: string;
  /** What it did: "Searched the web" */
  title: string;
  /** The same while it happens: "Searching the web" */
  doing?: string;
  /** Left out: done. `queued` and `skipped` are not shown, they didn't happen */
  status?: RunStatus;
  /** A short fact at the end of the row: "11 matches" */
  detail?: string;
  /** The reasoning itself, as plain text */
  text?: string;
  sources?: ThinkingSource[];
};

export type ThinkingStateProps = {
  /** What really happened, in order. Add one when the event for it arrives */
  steps: ThinkingStep[];
  /** Set it to done in the same update that brings the first words of the answer: then nothing on the page moves */
  status?: Extract<RunStatus, "running" | "done" | "failed" | "stopped">;
  /** Epoch ms */
  startedAt?: number;
  endedAt?: number;
  /** Epoch ms. Without it the timer runs by itself */
  now?: number;
  /** Left out: open while it works, shut once it is over, and whatever a person chose after that */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Why it failed */
  error?: string;
  /** Sources per step before "+3 more" */
  sourceLimit?: number;
  /** Rows before the earlier ones fold away */
  limit?: number;
  className?: string;
};

/** Only what has begun. A step can't still run after the whole thing is over, even if its last event got lost */
export function happened(steps: ThinkingStep[], status: RunStatus): (ThinkingStep & { status: RunStatus })[] {
  return steps
    .map((s) => ({ ...s, status: s.status ?? "done" }))
    .filter((s) => s.status !== "queued" && s.status !== "skipped")
    .map((s) => (s.status === "running" && status !== "running" ? { ...s, status: status === "done" ? "done" as const : "stopped" as const } : s));
}

const OVER = { done: "Worked for", failed: "Failed after", stopped: "Stopped after" };
const BARE = { done: "Finished thinking", failed: "Thinking failed", stopped: "Stopped thinking" };
const web = (href: string | undefined) => (href && /^https?:\/\//i.test(href) ? href : undefined);

export function ThinkingState({ steps: all, status = "running", startedAt, endedAt, now: nowProp, open: openProp, onOpenChange, error, sourceLimit = 4, limit = 8, className }: ThinkingStateProps) {
  const uid = useId();
  // null until a person decides
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [whole, setWhole] = useState<string[]>([]);
  const body = useRef<HTMLDivElement>(null);
  const working = status === "running";
  const steps = happened(all, status);
  const now = useNow(working && startedAt !== undefined, 1000, nowProp);

  // Someone who is inside, on a link, doesn't get the panel pulled away
  const was = useRef(status);
  if (was.current !== status) {
    if (was.current === "running" && chosen === null && body.current?.contains(document.activeElement)) setChosen(true);
    was.current = status;
  }
  // Not useControllable: "nobody has decided yet" is a third state, and it follows the status
  const shown = openProp ?? chosen ?? working;
  const toggle = () => {
    setChosen(!shown);
    onOpenChange?.(!shown);
  };

  const ms = startedAt === undefined ? null : Math.max(0, (endedAt ?? now) - startedAt);
  const current = steps.findLast((s) => s.status === "running");
  // Open, the step stands in the list. Shut, the header is the only place that can say it
  const doing = shown || !current ? "Thinking" : (current.doing ?? current.title);
  const result = working ? "" : ms === null ? BARE[status] : `${OVER[status]} ${formatDuration(ms)}`;
  const [from] = whole.includes("*") ? [0] : around(steps.length, steps.length - 1, limit);
  const rows = steps.slice(from);

  const head = working ? (
    <>
      <span className="ds-think__label"><ThinkingLoader variant="plain" phases={[doing]} phase={0} /></span>
      {ms !== null && ms >= 1000 && <span className="ds-think__time">{formatDuration(ms, true)}</span>}
    </>
  ) : (
    <><StatusGlyph status={status} /><span className="ds-think__over">{result}</span></>
  );
  return (
    <section className={cx("ds-think", className)} data-auto={(openProp === undefined && chosen === null) || undefined} aria-label="Thinking">
      <Style name="thinking-state">{css}</Style>
      {steps.length ? (
        <button type="button" className="ds-think__head" aria-expanded={shown} aria-controls={`${uid}-steps`} onClick={toggle}>{head}<Chevron open={shown} /></button>
      ) : (
        <div className="ds-think__head">{head}</div>
      )}
      {error && status === "failed" && <p className="ds-think__error">{error}</p>}
      {/* Mounted from the start, so the first step can glide in instead of appearing */}
      <Fold open={shown && steps.length > 0} id={`${uid}-steps`}>
        <div ref={body}>
          <Rail bare links={rows.slice(1).map((s, i) => ({ from: rows[i].id, to: s.id, active: working }))}>
            {from > 0 && <button type="button" className="ds-think__rest" onClick={() => setWhole([...whole, "*"])}>{from} earlier</button>}
            <ol>
              {rows.map((s) => {
                const some = whole.includes(s.id) || (s.sources?.length ?? 0) <= sourceLimit + 1 ? s.sources ?? [] : s.sources!.slice(0, sourceLimit);
                const rest = (s.sources?.length ?? 0) - some.length;
                return (
                  <li key={s.id} className="ds-rail__item ds-think__step" data-status={s.status} aria-current={s.status === "running" ? "step" : undefined}>
                    <RailDot id={s.id}><StatusGlyph status={s.status} title={STATUS[s.status].label} /></RailDot>
                    <div className="ds-rail__row">
                      <span className="ds-think__title">{s.status === "running" ? (s.doing ?? s.title) : s.title}</span>
                      {s.detail && <span className="ds-think__detail" dir="auto">{s.detail}</span>}
                    </div>
                    {s.text && <p className="ds-think__text">{s.text}</p>}
                    {some.length > 0 && (
                      <ul className="ds-think__sources" aria-label="Sources">
                        {some.map((x) => {
                          const href = web(x.href);
                          const link = href && <a className="ds-think__chip" href={href} target="_blank" rel="noreferrer">{x.label}<Hidden> (opens in a new tab)</Hidden></a>;
                          return <li key={x.id}>{link ? x.title ? <Tooltip content={x.title}>{link}</Tooltip> : link : <Badge size="md" title={x.title}>{x.label}</Badge>}</li>;
                        })}
                        {rest > 0 && <li><button type="button" className="ds-think__chip" onClick={() => setWhole([...whole, s.id])}>+{rest} more<Hidden> sources</Hidden></button></li>}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ol>
          </Rail>
        </div>
      </Fold>
      <Announce>{working ? (current ? (current.doing ?? current.title) : "Thinking") : result}</Announce>
    </section>
  );
}

const css = `
.ds-think { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
/* Its glyph stands on the rail's line, its text where the text of the rows starts */
.ds-think__head { appearance: none; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: fit-content; max-width: 100%; min-height: 28px; margin: 0; padding: 4px 8px 4px 12px; border: 0; border-radius: var(--ds-radius); background: none; font: inherit; color: var(--ds-muted); text-align: start; }
.ds-think button.ds-think__head { cursor: pointer; }
.ds-think button.ds-think__head:hover { color: var(--ds-ink); background: var(--ds-subtle); }
.ds-think button.ds-think__head:focus-visible, .ds-think__chip:focus-visible, .ds-think__rest:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 1px; }
.ds-think__label { flex: 0 1 auto; min-width: 0; display: flex; }
.ds-think__label > span { gap: 8px; }
.ds-think__time { flex: none; font-variant-numeric: tabular-nums; }
.ds-think__over { min-width: 0; font-weight: 500; font-variant-numeric: tabular-nums; }
/* It folds by itself in one frame: the answer below stands where it will stay */
.ds-think[data-auto] > .ds-fold { transition: none; }
.ds-think .ds-rail { margin-block: 0 4px; }
.ds-think__step { animation: ds-think-in var(--ds-dur-4) var(--ds-ease); }
.ds-think__title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-think li[data-status="done"] .ds-think__title { color: var(--ds-muted); }
/* The header moves already */
.ds-think .ds-rail .ds-glyph[data-spin] { animation: none; }
.ds-think__detail { flex: none; max-width: 45%; color: var(--ds-muted); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-think__text { margin: -4px 0 6px; padding-inline: var(--rail-text, 28px) 8px; color: var(--ds-muted); overflow-wrap: anywhere; white-space: pre-line; }
.ds-think .ds-think__sources { list-style: none; display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 8px; padding: 0; padding-inline: var(--rail-text, 28px) 8px; }
.ds-think__sources li { min-width: 0; max-width: 100%; }
.ds-think__chip { appearance: none; box-sizing: border-box; display: block; max-width: 100%; height: 24px; margin: 0; padding: 0 8px; border: 0; border-radius: var(--ds-radius-sm); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); font: 400 12px/24px var(--ds-font); color: var(--ds-ink); text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.ds-think__chip:hover { background: var(--ds-subtle-solid); }
button.ds-think__chip { color: var(--ds-muted); }
/* No link, no edge: a source that can't be opened is only a name, but as tall as its neighbors */
.ds-think__sources .ui-bdgc { height: 24px; font-weight: 400; }
.ds-think__error { margin: 0 0 4px; padding-inline: 36px 8px; color: var(--ds-danger); overflow-wrap: anywhere; }
.ds-think__rest { all: unset; box-sizing: border-box; display: block; margin-block: 1px; margin-inline-start: 24px; padding: 2px 4px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: pointer; }
.ds-think__rest:hover { background: var(--ds-subtle); color: var(--ds-ink); }
@keyframes ds-think-in { from { opacity: 0; transform: translateY(4px); } }
@media (pointer: coarse) { .ds-think__chip { height: 32px; line-height: 32px; } }
@media (prefers-reduced-motion: reduce) { .ds-think__step { animation: none; } }
`;
