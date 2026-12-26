"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, cx, Fold, formatClock, StatusGlyph, Style, useControllable, useNow, type Approval, type Risk, useAction } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { Checkbox } from "./checkbox-clean";

/*
 * Approval Card – an agent stops and asks before it acts.
 * Built for this kit from specs/components/approval-card.md; the worked example for the "Asking a person" family.
 *
 * The card has one job: nobody approves something they didn't see. So the preview is always there, no button has
 * the focus on its own, running out of time counts as no, and the decision stays behind as one line.
 */

export type ApprovalStatus = Approval["status"];

export type ApprovalCardProps = {
  /** What will happen, as a sentence without a full stop: "Merge #482 into main" */
  title: string;
  description?: ReactNode;
  /** Who asks – read before the title */
  agent?: string;
  risk?: Risk;
  /** Exactly what is affected: files, recipients, amounts */
  details?: { id: string; label: ReactNode; meta?: ReactNode }[];
  /** Your own preview (a diff, a map, a message) above the details */
  children?: ReactNode;
  status?: ApprovalStatus;
  defaultStatus?: ApprovalStatus;
  /**
   * The answer. Return a promise and the card locks until it settles; if it rejects, the request stays open and shows
   * the error's message.
   */
  onDecide?: (decision: "approved" | "denied", options: { always: boolean }) => void | Promise<unknown>;
  onStatusChange?: (status: ApprovalStatus) => void;
  /** Time to answer, in seconds. Stands still while someone points at or focuses the card */
  expiresIn?: number;
  /** Shows "Ask again" once it has expired */
  onAskAgain?: () => void;
  /** Offers "Always allow this" – leave it out for anything that can't be undone */
  allowAlways?: boolean;
  approveLabel?: string;
  denyLabel?: string;
  className?: string;
};

const RISK = { low: { tone: "neutral", label: "Low risk" }, medium: { tone: "warning", label: "Medium risk" }, high: { tone: "danger", label: "High risk" } } as const;
const RESULT: Record<Exclude<ApprovalStatus, "pending">, { text: string; glyph: "done" | "stopped" | "skipped" }> = {
  approved: { text: "Approved", glyph: "done" },
  denied: { text: "Denied. Nothing was changed", glyph: "stopped" },
  expired: { text: "Nobody answered in time. Nothing was changed", glyph: "skipped" },
};

export function ApprovalCard({
  title, description, agent, risk, details, children, status: controlled, defaultStatus = "pending", onDecide, onStatusChange,
  expiresIn, onAskAgain, allowAlways, approveLabel = "Approve", denyLabel = "Deny", className,
}: ApprovalCardProps) {
  const uid = useId();
  const [status, setStatus] = useControllable(controlled, defaultStatus, onStatusChange);
  const [always, setAlways] = useState(false);
  const [attention, setAttention] = useState(false);
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Can't be sent twice, and the focus moves to the title when the buttons fold away
  const { busy, error, run } = useAction<"approved" | "denied">(root, heading);
  const open = status === "pending";

  const left = useCountdown(open && !busy ? expiresIn : undefined, attention, () => setStatus("expired"));

  function decide(decision: "approved" | "denied") {
    if (!open) return;
    run(decision, () => onDecide?.(decision, { always }), { done: () => setStatus(decision), fallback: "That didn't work. The request is still open." });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!open || e.defaultPrevented) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      decide("approved");
    } else if (e.key === "Escape") {
      e.preventDefault();
      decide("denied");
    }
  }

  const result = open ? null : RESULT[status];
  return (
    <section
      ref={root} className={cx("ds-appr", className)} data-status={status} aria-labelledby={`${uid}-t`} onKeyDown={onKeyDown}
      onPointerEnter={() => setAttention(true)} onPointerLeave={(e) => setAttention(e.currentTarget.contains(document.activeElement))}
      onFocus={() => setAttention(true)} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setAttention(false)}
    >
      <Style name="approval-card">{css}</Style>
      <header className="ds-appr__head">
        <StatusGlyph status={result ? result.glyph : "waiting"} />
        <div className="ds-appr__title">
          <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>
            {agent && <span className="ds-appr__agent">{agent} wants to: </span>}
            {title}
          </h3>
          <p>{result ? result.text : description}</p>
        </div>
        {open && risk && <Badge tone={RISK[risk].tone}>{RISK[risk].label}</Badge>}
        {status === "expired" && onAskAgain && <Button size="sm" variant="secondary" onClick={onAskAgain}>Ask again</Button>}
      </header>

      <Fold open={open}>
        {children && <div className="ds-appr__preview">{children}</div>}
        {!!details?.length && (
          <ul className="ds-appr__details">
            {details.map((d) => (
              <li key={d.id}>
                <span>{d.label}</span>
                {d.meta != null && <span className="ds-appr__meta">{d.meta}</span>}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="ds-appr__error" role="alert">{error.text}</p>}
        <footer className="ds-appr__foot">
          <div className="ds-appr__side">
            {allowAlways && <Checkbox label="Always allow this" checked={always} onChange={(e) => setAlways(e.target.checked)} disabled={!!busy} />}
            {left !== null && (
              <span className="ds-appr__left" data-soon={left <= 10_000 || undefined}>
                Expires in {formatClock(left)}
              </span>
            )}
          </div>
          <Button variant="ghost" onClick={() => decide("denied")} disabled={busy === "approved"} loading={busy === "denied"} aria-keyshortcuts="Escape">{denyLabel}</Button>
          <Button variant={risk === "high" ? "destructive" : "primary"} onClick={() => decide("approved")} disabled={busy === "denied"} loading={busy === "approved"} aria-keyshortcuts="Meta+Enter Control+Enter">{approveLabel}</Button>
        </footer>
      </Fold>
      <Announce>{result ? `${title}: ${result.text}` : left !== null && left <= 10_000 ? `${title} expires in 10 seconds` : ""}</Announce>
    </section>
  );
}

/** Ms left, standing still while `held`. null without a time limit */
function useCountdown(seconds: number | undefined, held: boolean, onOver: () => void): number | null {
  const active = seconds !== undefined;
  const now = useNow(active, 250);
  const spent = useRef(0);
  const last = useRef<number | null>(null);
  const over = useRef(onOver);
  over.current = onOver;
  useEffect(() => {
    spent.current = 0;
    last.current = null;
  }, [seconds]);
  useEffect(() => {
    if (!active) return;
    if (last.current !== null && !held) spent.current += Math.max(0, now - last.current);
    last.current = now;
    if (spent.current >= seconds * 1000) over.current();
  }, [now, active, held, seconds]);
  if (!active) return null;
  // Rounded up: "0:01" while there is any time left, never "0:00" with buttons still working
  return Math.max(0, Math.ceil((seconds * 1000 - spent.current) / 1000) * 1000);
}

const css = `
.ds-appr {
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface);
  border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); container-type: inline-size;
}
.ds-appr__head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px; }
.ds-appr__head > .ds-glyph { margin-top: 2px; }
.ds-appr__title { flex: 1; min-width: 0; }
.ds-appr h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-appr h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-appr__agent { color: var(--ds-muted); font-weight: 400; }
.ds-appr p { margin: 0; }
.ds-appr__title p { color: var(--ds-muted); }
.ds-appr__preview { padding: 0 16px 12px; }
.ds-appr__details { list-style: none; margin: 0 16px 12px; padding: 4px 0; border-radius: var(--ds-radius); background: var(--ds-subtle); max-height: 168px; overflow: auto; }
.ds-appr__details li { display: flex; gap: 12px; padding: 4px 12px; }
.ds-appr__details li > :first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-appr__meta { color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-appr__error { margin: 0 16px 12px !important; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-appr__foot { display: flex; align-items: center; gap: 6px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-appr__side { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; }
.ds-appr__left { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-appr__left[data-soon] { color: var(--ds-warning); }
@container (max-width: 380px) {
  .ds-appr__foot { flex-wrap: wrap; }
  .ds-appr__side { flex-basis: 100%; padding-bottom: 6px; }
  .ds-appr__foot > button { flex: 1; }
}
`;
