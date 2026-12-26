"use client";

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Announce, cx, Fold, formatClock, plural, StatusGlyph, Style, useControllable, useNow, type Risk } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Permission Request – an agent asks for one right on one thing: once, for an hour, or always.
 * Built for this kit from specs/components/permission-request.md. Same card as approval-card, but the answer lasts.
 *
 * An approval is over when it is given. A permission goes on, so the line it leaves behind is alive: it says for what
 * and for how long, it can be revoked, and an hour ends by itself. The card only shows that. Check `until` where the
 * agent acts, too.
 */

export type PermissionScope = "once" | "timed" | "always";
export type PermissionState = {
  status: "allowed" | "denied" | "revoked";
  scope?: PermissionScope;
  /** Epoch ms */
  at: number;
  /** Epoch ms – only for "timed". From then on it counts as no */
  until?: number;
};

export type PermissionRequestProps = {
  /** Who asks – read before the action */
  agent?: string;
  /** Read after "wants to", without a full stop: "push to main" */
  action: string;
  /** The one thing it is about, by its full name: "acme/web", "refunds@acme.test". Never a category like "your repositories" */
  target: string;
  /** Why it needs this, in the agent's words */
  reason?: ReactNode;
  /** low: safe · medium: risky · high: can't be undone, so "Always" isn't offered and the card says so */
  risk?: Risk;
  /** Exactly what will happen: files, recipients, amounts */
  details?: { id: string; label: ReactNode; meta?: ReactNode }[];
  /** Details before "4 more" */
  limit?: number;
  /** What can be chosen, in this order. A single one leaves out the choice */
  scopes?: PermissionScope[];
  scope?: PermissionScope;
  defaultScope?: PermissionScope;
  onScopeChange?: (scope: PermissionScope) => void;
  /** How long "timed" holds */
  minutes?: number;
  /** null while it is open */
  state?: PermissionState | null;
  defaultState?: PermissionState | null;
  onStateChange?: (state: PermissionState | null) => void;
  /** The answer. Return a promise and the card locks until it settles; if it rejects, the request stays open and says why */
  onDecide?: (decision: "allowed" | "denied", options: { scope: PermissionScope; until?: number }) => void | Promise<unknown>;
  /** Shows Revoke while a permission holds. Return a promise and it waits for it */
  onRevoke?: () => void | Promise<unknown>;
  /** Epoch ms. Without it the card keeps its own clock */
  now?: number;
  /** Its outline, while the data is on its way */
  loading?: boolean;
  className?: string;
};

const RISK = { low: { tone: "neutral", label: "Low risk" }, medium: { tone: "warning", label: "Medium risk" }, high: { tone: "danger", label: "High risk" } } as const;
const SCOPES: PermissionScope[] = ["once", "timed", "always"];
const span = (minutes: number) => (minutes % 60 ? plural(minutes, "minute") : plural(minutes / 60, "hour"));

/** The choices for a right. What can't be undone is never allowed for always, even if the caller lists it */
export function offeredScopes(scopes: readonly PermissionScope[], risk: Risk): PermissionScope[] {
  const left = scopes.filter((s) => s !== "always" || risk !== "high");
  return left.length ? left : ["once"];
}

export function PermissionRequest({ loading, className, ...props }: PermissionRequestProps) {
  return (
    <>
      <Style name="permission-request">{css}</Style>
      {loading ? (
        <Loading className={cx("ds-perm", className)} label="Loading a request">
          <div className="ds-perm__head">
            <Skeleton width={16} height={16} radius="50%" style={{ marginTop: 2 }} />
            <div className="ds-perm__title"><Skeleton line width="56%" /><Skeleton line width="72%" /></div>
          </div>
          <div className="ds-perm__box"><Skeleton line={28} width="44%" style={{ marginInline: 12 }} /></div>
          <div className="ds-perm__covers"><Skeleton line width="46%" /></div>
          <div className="ds-perm__foot"><div className="ds-perm__side"><Skeleton width={168} height={28} radius={7} /></div><Skeleton width={92} height={28} radius={7} style={{ marginInlineStart: "auto" }} /></div>
        </Loading>
      ) : <Card className={className} {...props} />}
    </>
  );
}

function Card({
  agent, action, target, reason, risk = "medium", details = [], limit = 4, scopes = SCOPES, scope: scopeProp, defaultScope = "once", onScopeChange, minutes = 60,
  state: controlled, defaultState = null, onStateChange, onDecide, onRevoke, now: nowProp, className,
}: Omit<PermissionRequestProps, "loading">) {
  const uid = useId();
  const [state, setState] = useControllable<PermissionState | null>(controlled, defaultState, onStateChange);
  const [picked, setPicked] = useControllable(scopeProp, defaultScope, onScopeChange);
  const [busy, setBusy] = useState<"allowed" | "denied" | "revoked" | null>(null);
  const [error, setError] = useState<{ text: string; open: boolean } | null>(null);
  const [all, setAll] = useState(false);
  // A ref, not state: two clicks in the same frame must not both get through
  const locked = useRef(false);
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** What had the focus when the answer was given */
  const came = useRef<HTMLElement | null>(null);

  const open = !state;
  const until = state?.status === "allowed" ? state.until : undefined;
  // Ticks while it is open, so `until` starts from now, and while the hour runs. Not after that
  const past = useRef<number | undefined>(undefined);
  const now = useNow(open || (until !== undefined && until !== past.current), 1000, nowProp);
  const over = until !== undefined && now >= until;
  past.current = over ? until : undefined;
  const holds = state?.status === "allowed" && !over;
  const canRevoke = holds && state.scope !== "once" && !!onRevoke;

  const offered = offeredScopes(scopes, risk);
  const scope = offered.includes(picked) ? picked : offered[0];

  async function run(next: "allowed" | "denied" | "revoked", call: () => void | Promise<unknown>, then: () => void) {
    if (locked.current) return;
    locked.current = true;
    came.current = root.current?.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    setError(null);
    try {
      const result = call();
      if (result instanceof Promise) {
        setBusy(next);
        await result;
      }
      then();
    } catch (e) {
      setError({ open, text: e instanceof Error && e.message ? e.message : open ? "That didn't work. The request is still open." : "That didn't work. The permission still holds." });
    } finally {
      locked.current = false;
      setBusy(null);
    }
  }
  function decide(decision: "allowed" | "denied") {
    if (!open) return;
    // Counted from the click, so the card and whoever checks the right agree to the millisecond
    const ends = decision === "allowed" && scope === "timed" ? { until: now + minutes * 60_000 } : {};
    run(decision, () => onDecide?.(decision, { scope, ...ends }), () => setState(decision === "allowed" ? { status: "allowed", scope, at: now, ...ends } : { status: "denied", at: now }));
  }
  const revoke = () => state && run("revoked", () => onRevoke?.(), () => setState({ ...state, status: "revoked", at: now }));

  function onKeyDown(e: KeyboardEvent) {
    if (!open || e.defaultPrevented || e.repeat) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      decide("allowed");
    } else if (e.key === "Escape") {
      e.preventDefault();
      decide("denied");
    }
  }

  // Buttons are switched off, folded away or gone after an answer, and Revoke goes when the hour is over. If one of
  // them had the focus, it gets it back, and if it can't take it, the title does // kernel?
  const onRevokeButton = useRef(false);
  useLayoutEffect(() => {
    if (busy) return;
    const from = came.current;
    came.current = null;
    const at = document.activeElement;
    const lost = !at || at === document.body || (!!root.current?.contains(at) && !!at.closest("[inert]"));
    const gone = onRevokeButton.current && !canRevoke;
    if (gone) onRevokeButton.current = false;
    if (!lost || (!from && !gone)) return;
    (from?.isConnected && !from.closest("[inert]") ? from : heading.current)?.focus();
  }, [busy, open, canRevoke, error]);

  const length = span(minutes);
  // Never more than was granted, whatever the clock says on the first render
  const left = until !== undefined ? Math.max(0, Math.min(until - now, until - state!.at)) : 0;
  const result = !state ? null
    : state.status === "denied" ? "Denied. Nothing was changed"
    : state.status === "revoked" ? `Revoked for ${target}. It has to ask again`
    : over ? `The time for ${target} is up. It has to ask again`
    : state.scope === "always" ? `Always allowed for ${target}`
    : until !== undefined ? null
    : `Allowed once for ${target}`;
  const covers = {
    once: "Only this time, and nowhere else.",
    timed: `Every time in the next ${length === "1 hour" ? "hour" : length}, and nowhere else.`,
    always: "Every time until you revoke it, and nowhere else.",
  }[scope];
  const shown = all ? details : details.slice(0, limit);
  const title = `${agent ? `${agent} wants to` : "Allow"}: ${action}`;
  return (
    <section ref={root} className={cx("ds-perm", className)} data-status={over ? "over" : (state?.status ?? "open")} aria-labelledby={`${uid}-t`} onKeyDown={onKeyDown}>
      <header className="ds-perm__head">
        <StatusGlyph status={open ? "waiting" : holds ? "done" : over ? "skipped" : "stopped"} />
        <div className="ds-perm__title">
          <h3 id={`${uid}-t`} ref={heading} tabIndex={-1}>
            <span className="ds-perm__quiet">{agent ? `${agent} wants to: ` : "Allow: "}</span>
            {action}
          </h3>
          {open ? reason && <p>{reason}</p> : <p className="ds-perm__time">{result ?? `Allowed for ${target}, ${formatClock(Math.ceil(left / 1000) * 1000)} left`}</p>}
        </div>
        {open && <Badge tone={RISK[risk].tone}>{RISK[risk].label}</Badge>}
        {canRevoke && <Button size="sm" variant="secondary" loading={busy === "revoked"} aria-label={`Revoke: ${action}, ${target}`} onClick={revoke} onFocus={() => (onRevokeButton.current = true)} onBlur={() => (onRevokeButton.current = false)}>Revoke</Button>}
      </header>
      {error && !error.open && holds && <p className="ds-perm__error" role="alert">{error.text}</p>}

      <Fold open={open}>
        <div className="ds-perm__box">
          <p className="ds-perm__target" id={`${uid}-r`}>{target}</p>
          {!!details.length && (
            <ul aria-label="What will happen">
              {shown.map((d) => (
                <li key={d.id}>
                  <span>{d.label}</span>
                  {d.meta != null && <span className="ds-perm__meta">{d.meta}</span>}
                </li>
              ))}
            </ul>
          )}
          {details.length > limit && <Button size="sm" variant="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show less" : `${details.length - limit} more`}</Button>}
        </div>
        <p className="ds-perm__covers" id={`${uid}-c`}>{covers}{risk === "high" && " It can't be undone."}</p>
        {error?.open && <p className="ds-perm__error" role="alert">{error.text}</p>}
        <footer className="ds-perm__foot">
          <div className="ds-perm__side">
            {offered.length > 1 && (
              <SegmentedControl aria-label="How long" variant="tray" value={scope} onChange={(s) => !locked.current && setPicked(s)} options={offered.map((s) => ({ value: s, label: s === "once" ? "Once" : s === "timed" ? length : "Always" }))} />
            )}
          </div>
          <Button variant="ghost" onClick={() => decide("denied")} disabled={busy === "allowed"} loading={busy === "denied"} aria-keyshortcuts="Escape">Deny</Button>
          <Button variant={risk === "high" ? "destructive" : "primary"} onClick={() => decide("allowed")} disabled={busy === "denied"} loading={busy === "allowed"} aria-describedby={`${uid}-r ${uid}-c`} aria-keyshortcuts="Meta+Enter Control+Enter">
            {scope === "always" ? "Always allow" : scope === "timed" ? `Allow ${length}` : "Allow once"}
          </Button>
        </footer>
      </Fold>
      {/* Without the clock: it speaks when something changes, not every second */}
      <Announce>{open ? title : `${title}. ${result ?? `Allowed for ${target}, for ${length}`}`}</Announce>
    </section>
  );
}

const css = `
.ds-perm {
  font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); outline: 1px solid transparent;
  border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); container-type: inline-size;
}
.ds-perm__head { display: flex; align-items: flex-start; gap: 8px; padding: 12px 16px; }
.ds-perm__head > .ds-glyph { margin-top: 2px; }
.ds-perm__title { flex: 1; min-width: 0; }
.ds-perm h3 { margin: 0; font-size: 13px; line-height: 20px; font-weight: 500; overflow-wrap: anywhere; border-radius: var(--ds-radius-sm); outline: none; }
.ds-perm h3:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-perm__quiet { color: var(--ds-muted); font-weight: 400; }
.ds-perm p { margin: 0; overflow-wrap: anywhere; }
.ds-perm__title p { color: var(--ds-muted); }
.ds-perm__time { font-variant-numeric: tabular-nums; }
.ds-perm__box { margin: 0 16px 12px; padding: 4px 0; border-radius: var(--ds-radius); background: var(--ds-subtle); }
.ds-perm__box ul { list-style: none; margin: 0; padding: 0; }
.ds-perm__box li { display: flex; gap: 12px; padding: 4px 12px; }
.ds-perm__box li > :first-child { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-perm__box > button { margin: 0 4px; }
.ds-perm .ds-perm__target { padding: 4px 12px; font-weight: 500; }
.ds-perm__meta { color: var(--ds-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
.ds-perm .ds-perm__covers { padding: 0 16px 12px; color: var(--ds-muted); }
.ds-perm .ds-perm__error { margin: 0 16px 12px; padding: 8px 12px; border-radius: var(--ds-radius); color: var(--ds-danger); background: var(--ds-danger-soft); }
.ds-perm__foot { display: flex; align-items: center; gap: 6px; padding: 10px 12px 10px 16px; border-top: 0.5px solid var(--ds-border); }
.ds-perm__side { flex: 1; min-width: 0; }
@container (max-width: 400px) {
  .ds-perm__foot { flex-wrap: wrap; }
  .ds-perm__side { flex-basis: 100%; padding-bottom: 6px; }
  .ds-perm__side:empty { display: none; }
  .ds-perm__foot > button { flex: 1; }
}
`;
