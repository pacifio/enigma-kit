"use client";

import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import { agentColor, AgentMark, Chevron, cx, Fold, Style, useControllable, useRoving, useSize } from "@/kernel";
import { Badge } from "@/components/ui/badge-clean";
import { Button } from "@/components/ui/button-clean";
import { Card } from "@/components/ui/card-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";
import { Loading, Skeleton } from "@/components/ui/skeleton-clean";

/*
 * Agent Gallery – a few agents side by side like books on a shelf, one of them open.
 * Built for this kit from specs/blocks/agent-gallery.md.
 *
 * What was hard is that a panel grows while there is text in it. The text has the width of the open panel from the
 * start, worked out by the browser from the width of the row, and the panel only uncovers it. So no word changes its
 * line on the way. Only flex-grow moves: what one panel gives, the other takes, and the row stays as wide as it is.
 */

export type GalleryAgent = {
  id: string;
  name: string;
  /** What it does for you, in a sentence or two */
  description: string;
  /** What sets it off: "A customer writes to support" */
  trigger?: string;
  /** What it does then, each in a few words */
  steps?: string[];
  /** Where it stops and asks: "It never sends money by itself" */
  limit?: string;
  /** What it can do or works with, as small labels */
  skills?: string[];
  /** A real screen in place of the steps */
  picture?: ReactNode;
  /** A token: "var(--ds-agent-3)". By its place, if left out */
  color?: string;
};

export type AgentGalleryProps = {
  agents: GalleryAgent[];
  /** Id of the open one. On a phone all can be shut, and then it is null */
  open?: string | null;
  /** The one in the middle, if left out */
  defaultOpen?: string | null;
  onOpenChange?: (id: string | null) => void;
  /** Without it there is no button */
  onAction?: (id: string) => void;
  /** On that button. The name of the agent is read out after it */
  actionLabel?: string;
  title?: string;
  subtitle?: ReactNode;
  loading?: boolean;
  className?: string;
};

/** Px: a shut panel, the gap between two, and the least an open one needs */
const SLIM = 56;
const GAP = 8;
const LEAST = 440;
/** Whether the panels stand next to each other. If not, they are a list that folds */
export const standsUpright = (width: number, count: number) => width - (count - 1) * (SLIM + GAP) >= LEAST;

export function AgentGallery({ agents, open: openProp, defaultOpen, onOpenChange, onAction, actionLabel = "See it work", title, subtitle, loading, className }: AgentGalleryProps) {
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const { width } = useSize(root);
  const [open, setOpen] = useControllable<string | null>(openProp, defaultOpen === undefined ? (agents[Math.floor((agents.length - 1) / 2)]?.id ?? null) : defaultOpen, onOpenChange);
  // Before it is measured, and on a server, it is drawn upright
  const upright = !width || standsUpright(width, agents.length);
  const alone = agents.length === 1;
  const found = agents.findIndex((a) => a.id === open);
  // Upright there is always one open
  const at = found < 0 && (upright || alone) ? 0 : found;
  const keys = useRoving(agents.length, { orientation: "horizontal", loop: true });

  const head = (title || subtitle) && <header className="ds-gal__head">{title && <h2 id={`${uid}-t`}>{title}</h2>}{subtitle && <p>{subtitle}</p>}</header>;
  const frame = (children: ReactNode) => (
    <section ref={root} className={cx("ds-gal", className)} aria-labelledby={title ? `${uid}-t` : undefined} aria-label={title ? undefined : "Agents"} aria-busy={loading || undefined}>
      <Style name="agent-gallery">{css}</Style>
      {head}
      {children}
    </section>
  );
  if (loading) return frame(<Loading className="ds-gal__soon" data-upright={width >= LEAST || undefined} label="Loading the agents">{[48, 280, 48].map((h, i) => <Skeleton key={i} height={width >= LEAST ? 320 : h} radius={10} />)}</Loading>);
  if (!agents.length) return frame(<Card><EmptyState bare icon={null} title="No agents to show yet" text="They stand here side by side once there are some." /></Card>);

  return frame(
    <>
      {/* The tabs live in their panels, so that they grow with them. The list of tabs only says that they belong together */}
      {upright && !alone && <div role="tablist" aria-label={title ?? "Agents"} aria-owns={agents.map((_, i) => `${uid}-b${i}`).join(" ")} />}
      <div className="ds-gal__row" data-upright={upright || undefined} data-alone={alone || undefined} style={{ "--count": agents.length } as CSSProperties}>
        {agents.map((a, i) => {
          const on = i === at;
          const label = <><AgentMark id={a.id} color="var(--tone)" /><span className="ds-gal__name">{a.name}</span></>;
          const tab = upright
            ? <button {...keys.item(i)} type="button" id={`${uid}-b${i}`} role="tab" aria-selected={on} aria-controls={`${uid}-p${i}`} tabIndex={on ? 0 : -1} title={on ? undefined : a.name} className="ds-gal__spine" onFocus={() => !on && setOpen(a.id)} onClick={() => !on && setOpen(a.id)}>{label}</button>
            : <h3><button type="button" id={`${uid}-b${i}`} aria-expanded={on} aria-controls={`${uid}-p${i}`} className="ds-gal__spine" onClick={() => setOpen(on ? null : a.id)}>{label}<Chevron open={on} /></button></h3>;
          return (
            <div key={a.id} className="ds-gal__panel" data-open={on || undefined} style={{ "--tone": a.color ?? agentColor(i) } as CSSProperties}>
              {alone ? <div className="ds-gal__spine">{label}</div> : tab}
              <div id={`${uid}-p${i}`} role={alone ? undefined : upright ? "tabpanel" : "region"} aria-labelledby={alone ? undefined : `${uid}-b${i}`} className="ds-gal__page" inert={!on}>
                <Fold open={upright || on}>
                  <div className="ds-gal__body">
                    <div className="ds-gal__words">
                      {upright && <h3>{a.name}</h3>}
                      <p>{a.description}</p>
                      {!!a.skills?.length && <ul aria-label="What it works with">{a.skills.map((s) => <li key={s}><Badge>{s}</Badge></li>)}</ul>}
                      {onAction && <Button variant={on ? "primary" : "secondary"} onClick={() => onAction(a.id)} aria-label={`${actionLabel}: ${a.name}`}>{actionLabel}</Button>}
                    </div>
                    {a.picture ? <div className="ds-gal__picture">{a.picture}</div> : (a.trigger || !!a.steps?.length || a.limit) && (
                      <Card className="ds-gal__how">
                        {a.trigger && <div><p>Starts when</p><p>{a.trigger}</p></div>}
                        {!!a.steps?.length && <div><p>Then it</p><ol>{a.steps.map((s) => <li key={s}>{s}</li>)}</ol></div>}
                        {a.limit && <div><p>Stops for you</p><p>{a.limit}</p></div>}
                      </Card>
                    )}
                  </div>
                </Fold>
              </div>
            </div>
          );
        })}
      </div>
      {/* Without scripts nothing can be opened. Then everything is */}
      {/* check-ok: styles – the kernel's Style would be lifted out of here and count with scripts as well */}
      <noscript><style>{plain}</style></noscript>
    </>,
  );
}

const css = `
.ds-gal { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-gal :is(h2, h3, p, ul, ol) { margin: 0; }
.ds-gal__head { display: grid; gap: 4px; justify-items: center; margin-bottom: 24px; text-align: center; }
.ds-gal__head h2 { font-size: 24px; line-height: 32px; font-weight: 500; text-wrap: balance; overflow-wrap: anywhere; }
.ds-gal__head p { max-width: 56ch; font-size: 14px; color: var(--ds-muted); text-wrap: balance; }
.ds-gal__row { display: grid; gap: ${GAP}px; }
.ds-gal__row[data-upright] { display: flex; }
.ds-gal__row[data-upright]:not([data-alone]) { min-height: 320px; }
.ds-gal__panel { position: relative; min-width: 0; border-radius: var(--ds-radius-lg); background: color-mix(in srgb, var(--tone) 9%, var(--ds-surface)); overflow: clip; }
.ds-gal [data-upright] > .ds-gal__panel { flex: 0 0 ${SLIM}px; display: flex; transition: flex-grow var(--ds-dur-5) var(--ds-ease), background-color var(--ds-dur-2) ease; }
.ds-gal [data-upright] > .ds-gal__panel[data-open] { flex-grow: 1; }
@media (hover: hover) { .ds-gal__panel:not([data-open]):hover { background: color-mix(in srgb, var(--tone) 16%, var(--ds-surface)); } }
.ds-gal__spine { box-sizing: border-box; display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 12px 16px; border: 0; border-radius: var(--ds-radius-lg); background: none; color: var(--ds-ink); font: 500 14px/20px var(--ds-font); text-align: start; }
button.ds-gal__spine { cursor: pointer; }
.ds-gal__spine:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* Open, the ring goes around the whole panel and not close to its text */
.ds-gal [data-upright] > [data-open]:has(> .ds-gal__spine:focus-visible) { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-gal [data-upright] > [data-open] > .ds-gal__spine:focus-visible { outline: none; }
.ds-gal__name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ds-gal [data-upright] .ds-gal__spine { position: relative; z-index: 1; flex: none; flex-direction: column; width: ${SLIM}px; padding: 20px 0; }
/* The words may be long, but the row isn't as high as a name wants it to be */
.ds-gal [data-upright] .ds-gal__name { flex: 1 1 0; min-height: 0; max-height: 100%; writing-mode: vertical-rl; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: opacity var(--ds-dur-2) ease; }
.ds-gal [data-upright] > [data-open] .ds-gal__name { opacity: 0; }
/* As wide as the open panel is in the end, from the first moment on */
.ds-gal [data-upright] .ds-gal__page { flex: none; display: grid; width: calc(100cqi - var(--count) * ${SLIM}px - (var(--count) - 1) * ${GAP}px); opacity: 0; transition: opacity var(--ds-dur-1) ease; }
.ds-gal [data-upright] > [data-open] > .ds-gal__page { opacity: 1; transition: opacity var(--ds-dur-4) ease var(--ds-dur-1); }
.ds-gal__page { container-type: inline-size; }
.ds-gal__body { display: grid; gap: 20px; padding: 4px 16px 16px; }
.ds-gal [data-upright] .ds-gal__body { height: 100%; box-sizing: border-box; padding: 20px 20px 20px 0; }
.ds-gal [data-upright] .ds-gal__body:dir(rtl) { padding: 20px 0 20px 20px; }
.ds-gal__words { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; min-width: 0; overflow-wrap: anywhere; }
.ds-gal__words > h3 { font-size: 20px; line-height: 28px; font-weight: 500; }
.ds-gal__words > p { max-width: 52ch; font-size: 14px; }
.ds-gal__words > ul { display: flex; flex-wrap: wrap; gap: 4px; padding: 0; list-style: none; }
.ds-gal__words > button { margin-top: 4px; }
.ds-gal .ds-gal__how { gap: 14px; align-self: start; min-width: 0; overflow-wrap: anywhere; }
.ds-gal__how > div { display: grid; gap: 2px; }
.ds-gal__how p:first-child { font-size: 12px; line-height: 16px; color: var(--ds-muted); }
.ds-gal__how ol { display: grid; gap: 4px; margin-top: 2px; padding-inline-start: 18px; }
.ds-gal__how li::marker { color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-gal__picture { min-width: 0; }
.ds-gal__picture > :is(img, video, svg) { display: block; width: 100%; height: auto; border-radius: var(--ds-radius); }
@container (min-width: 440px) { .ds-gal__page .ds-gal__body.ds-gal__body { grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); gap: 24px; } }
.ds-gal__soon { display: grid; gap: 8px; }
.ds-gal__soon[data-upright] { grid-template-columns: ${SLIM}px minmax(0, 1fr) ${SLIM}px; }
@media (prefers-reduced-motion: reduce) {
  .ds-gal [data-upright] > .ds-gal__panel, .ds-gal [data-upright] .ds-gal__name, .ds-gal [data-upright] .ds-gal__page, .ds-gal [data-upright] > [data-open] > .ds-gal__page { transition: none; }
}
`;
const plain = `
.ds-gal .ds-gal__row { display: grid; }
.ds-gal .ds-gal__row > .ds-gal__panel { display: block; }
.ds-gal .ds-gal__row > .ds-gal__panel > .ds-gal__spine { display: none; }
.ds-gal .ds-gal__row > .ds-gal__panel > .ds-gal__page { width: auto; opacity: 1; }
.ds-gal .ds-gal__row .ds-gal__body { padding: 16px; }
.ds-gal .ds-gal__row .ds-fold { grid-template-rows: 1fr; opacity: 1; }
`;
