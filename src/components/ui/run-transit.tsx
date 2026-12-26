"use client";

import { AgentMark, Announce, cx, formatDuration, formatPercent, Hidden, Style, timeLeft, useSteady, type Agent } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Button } from "./button-clean";
import { Loading, Skeleton } from "./skeleton-clean";

/*
 * Run Transit – one job that an agent carries from one place to another: from where, to where, how long still.
 * Built for this kit from specs/components/run-transit.md.
 *
 * What was hard is the time left. Every estimate wobbles, and a number that goes from four minutes to five and back
 * is worse than none. So a new one is printed only when it is a tenth below the printed one or a quarter above
 * it, and each stays for at least two seconds. The bar moves with every value: a bar may tremble, a sentence may not.
 */

export type TransitPlace = {
  /** Large and short: "Old shop" */
  name: string;
  /** A second line: "eu-central, 5,000 customers" */
  label?: string;
};
export type TransitStatus = "running" | "paused" | "done" | "failed";

export type RunTransitProps = {
  title: string;
  from: TransitPlace;
  to: TransitPlace;
  agent: Pick<Agent, "id" | "name" | "color">;
  status?: TransitStatus;
  /** 0–1. Leave it out rather than guess */
  progress?: number;
  /** Time left in ms, as often as it changes */
  eta?: number;
  /** How long it took in ms, once it's done */
  took?: number;
  /** Why it failed or rests, and what to do */
  note?: string;
  /** Without it there is no button */
  onOpen?: () => void;
  openLabel?: string;
  /** Nothing is known yet but the title */
  loading?: boolean;
  className?: string;
};

const TONE: Record<TransitStatus, BadgeTone> = { running: "info", paused: "neutral", done: "success", failed: "danger" };

export function RunTransit({ title, from, to, agent, status = "running", progress, eta, took, note, onOpen, openLabel = "Open", loading, className }: RunTransitProps) {
  const left = useSteady(eta, status);
  const known = status === "done" || (progress !== undefined && Number.isFinite(progress));
  const at = status === "done" ? 1 : known ? Math.min(1, Math.max(0, progress!)) : 0;
  const share = known ? formatPercent(Math.floor(at * 100) / 100) : "";
  const says = {
    running: left !== undefined ? timeLeft(left) : "Running",
    paused: "Paused",
    done: took !== undefined && Number.isFinite(took) ? `Done in ${formatDuration(took)}` : "Done",
    failed: share ? `Stopped at ${share}` : "Failed",
  }[status];
  const place = (p: TransitPlace, end?: boolean) => (
    <div className="ds-transit__place" data-end={end || undefined}>
      <Hidden>{end ? "To " : "From "}</Hidden>
      <span className="ds-transit__name" title={p.name}>{p.name}</span>
      {p.label && <span className="ds-transit__label" title={p.label}>{p.label}</span>}
    </div>
  );

  return (
    <section className={cx("ds-transit", className)} data-status={status} aria-label={title}>
      <Style name="run-transit">{css}</Style>
      <header className="ds-transit__head">
        <h3 title={title}>{title}</h3>
        {onOpen && <Button size="sm" variant="secondary" onClick={onOpen} aria-label={`${openLabel} ${title}`}>{openLabel}</Button>}
      </header>
      {loading ? (
        <Loading className="ds-transit__wait" label="Loading"><Skeleton width="34%" height={20} /><Skeleton width="34%" height={20} /><Skeleton className="ds-transit__long" height={6} radius={3} /></Loading>
      ) : (
        <div className="ds-transit__way">
          {place(from)}
          <span className="ds-transit__pill"><Badge size="md" tone={TONE[status]}><span key={says}>{says.charAt(0).toUpperCase() + says.slice(1)}</span></Badge></span>
          {place(to, true)}
          <div
            className="ds-transit__bar" role="progressbar" aria-label={`${agent.name} on the way from ${from.name} to ${to.name}`} aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={known ? Math.floor(at * 100) : undefined} aria-valuetext={[status === "failed" ? "" : share, says].filter(Boolean).join(", ")}
          >
            <span className="ds-transit__track"><i style={{ transform: `translateX(${(at - 1) * 100}%)` }} /></span>
            {/* The way is the card without its padding and the mark itself */}
            <span className="ds-transit__rider" style={{ transform: `translateX(calc(${at} * (100cqw - 60px)))` }} title={agent.name}><AgentMark id={agent.id} color={agent.color} working={status === "running"} /></span>
          </div>
          {note && <p className="ds-transit__note">{note}</p>}
        </div>
      )}
      <Announce>{loading ? "" : `${title}: ${says}`}</Announce>
    </section>
  );
}

const css = `
.ds-transit { container-type: inline-size; min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); background: var(--ds-surface); border-radius: var(--ds-radius-lg); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-transit__head { display: flex; align-items: center; gap: 12px; min-height: 40px; padding: 0 16px; }
.ds-transit h3 { flex: 1; min-width: 0; margin: 0; font: inherit; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-transit p { margin: 0; }
.ds-transit__way { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: start; column-gap: 16px; padding: 4px 16px 14px; }
.ds-transit__place { min-width: 0; display: grid; }
.ds-transit__place[data-end] { text-align: end; }
.ds-transit__name, .ds-transit__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-transit__name { font-size: 20px; line-height: 28px; font-weight: 500; letter-spacing: -0.01em; }
.ds-transit__label { color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-transit__pill { display: flex; padding-top: 4px; font-variant-numeric: tabular-nums; }
.ds-transit__pill span span { animation: ds-transit-in var(--ds-dur-3) ease; }
.ds-transit__bar { position: relative; grid-column: 1 / -1; height: 28px; margin-top: 10px; }
.ds-transit__track { position: absolute; inset: 11px 0; overflow: clip; border-radius: 3px; background: var(--ds-subtle-strong); }
/* Ends under the middle of the mark, which never sticks out of the track */
.ds-transit__track i { position: absolute; inset: 0 14px; background: var(--ds-accent); }
.ds-transit__track i::before { content: ""; position: absolute; inset: 0 calc(100% - 1px) 0 auto; width: 100%; background: inherit; }
.ds-transit__track i, .ds-transit__rider { transition: transform var(--ds-dur-5) var(--ds-ease), background var(--ds-dur-3) ease; }
.ds-transit[data-status="paused"] .ds-transit__track i { background: var(--ds-slate); }
.ds-transit[data-status="done"] .ds-transit__track i { background: var(--ds-green); }
.ds-transit[data-status="failed"] .ds-transit__track i { background: var(--ds-red); }
.ds-transit__rider { position: absolute; inset: 0 auto auto 0; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--ds-overlay); box-shadow: var(--ds-shadow-popover); outline: 1px solid transparent; }
.ds-transit__note { grid-column: 1 / -1; padding-top: 8px; color: var(--ds-muted); overflow-wrap: anywhere; }
.ds-transit[data-status="failed"] .ds-transit__note { color: var(--ds-danger); }
.ds-transit__wait { display: grid; grid-template-columns: 1fr 1fr; align-items: center; gap: 26px 16px; padding: 14px 16px 27px; }
.ds-transit__wait > :nth-of-type(2) { justify-self: end; }
.ds-transit__wait > .ds-transit__long { grid-column: 1 / -1; }
/* No room between two names: the time goes under the bar */
@container (max-width: 440px) {
  .ds-transit__way { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .ds-transit__pill { grid-area: 3 / 1 / auto / -1; padding-top: 8px; }
  .ds-transit__bar { grid-row: 2; }
}
@keyframes ds-transit-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .ds-transit__track i, .ds-transit__rider { transition: none; }
  .ds-transit__pill span span { animation: none; }
}
`;
