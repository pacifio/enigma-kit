"use client";

import { useId, useRef, type HTMLAttributes, type MouseEvent, type ReactNode, type CSSProperties } from "react";
import { cx, formatCount, Hidden, Style, Change, changeWords, Rolling } from "@/kernel";
import { Card, CardHeader } from "./card-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Stat Card – one number, its name, and how it changed compared to what.
 * Built for this kit from specs/components/stat-card.md.
 *
 * The arrow says which way it went, the color says whether that is good. Loading doesn't guess a size: every row is
 * the real one with its text swapped for a bar, and the chart stays in place unseen. The link or button lies over the
 * whole card, but under the chart – so a click on the chart is handed on to it.
 */

export type StatCardProps = {
  /** What the number is: "Cost per run" */
  label: string;
  /** A number rolls to its new value and goes through format; a string is shown as it is; null is unknown and reads "–" */
  value: number | string | null;
  format?: (n: number) => string;
  /** Change against the period before as a share: 0.124 is 12.4% more. null keeps its row free, left out there is no row */
  change?: number | null;
  /** Compared to what: "vs last week" */
  changeLabel?: string;
  /** A rise is bad news, as with cost or errors */
  lowerIsBetter?: boolean;
  /** 16px, before the label */
  icon?: ReactNode;
  /** Usually a TrendChart sparkline. Pass it while loading too: its height is what the card keeps free */
  chart?: ReactNode;
  /** The chart below the number, or beside it. In a narrow card it is always below */
  layout?: "stacked" | "inline";
  /** A small control at the top right. Stays clickable when the whole card is a link */
  action?: ReactNode;
  loading?: boolean;
  /** Why there is no new number, in a few words. Takes the place of the change; a value that is still known stays */
  error?: string;
  /** Makes the whole card a link */
  href?: string;
  /** Makes the whole card a button, or runs before the link is followed */
  onClick?: (event: MouseEvent<HTMLElement>) => void;
  /** One of a set is picked, for cards that choose what a chart shows */
  selected?: boolean;
  /** For the link or button: role="radio" with aria-checked, or a useRoving item */
  hitProps?: HTMLAttributes<HTMLElement> & { ref?: (el: HTMLElement | null) => void };
  className?: string;
};

export function StatCard({
  label, value, format = formatCount, change, changeLabel, lowerIsBetter, icon, chart, layout = "stacked", action, loading, error, href, onClick, selected, hitProps, className,
}: StatCardProps) {
  const uid = useId();
  const hit = useRef<HTMLElement | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const amount = typeof value === "number" && Number.isFinite(value) ? value : null;
  const text = amount !== null ? format(amount) : typeof value === "string" && value ? value : null;
  const moved = changeWords(change) !== "";
  const row = change !== undefined || !!changeLabel || !!error;
  const note = moved ? changeLabel : text === null ? "No data for this period" : "Nothing to compare with";
  const spoken = loading ? "Loading" : [text ?? "No value", error ?? (row ? [changeWords(change), note].filter(Boolean).join(" ") : "")].filter(Boolean).join(", ");

  const press = {
    ...(selected === undefined || hitProps?.role ? null : href ? { "aria-current": selected } : { "aria-pressed": selected }),
    "aria-labelledby": `${uid}-l ${uid}-v`,
    ...hitProps,
    onClick,
    ref: (el: HTMLElement | null) => {
      hit.current = el;
      hitProps?.ref?.(el);
    },
  };
  const name = <span id={`${uid}-l`} title={label}>{label}</span>;
  const hits = !!href || !!onClick;

  return (
    <Card
      as="section" className={cx("ds-stat", className)} aria-labelledby={`${uid}-l`} aria-busy={loading || undefined} interactive={hits} selected={selected} data-layout={layout}
      onClick={(e) => {
        // Pointing at the chart reads out its days, clicking it does what the rest of the card does
        if (!hits || !plot.current?.contains(e.target as Node)) return;
        hit.current?.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
      }}
    >
      <Style name="stat-card">{css}</Style>
      <CardHeader icon={icon} action={action} title={href ? <a href={href} {...press}>{name}</a> : onClick ? <button type="button" {...press}>{name}</button> : name} />
      <div className="ds-stat__main">
        <div className="ds-stat__text">
          {/* A number on its way is not a value, so only the final one is read out */}
          <span id={`${uid}-v`}><Hidden>{spoken}</Hidden></span>
          <div className="ds-stat__value" aria-hidden="true" style={{ "--n": text?.length ?? 1 } as CSSProperties}>{loading ? <Skeleton line width={88} height={18} /> : amount !== null ? <Rolling value={amount} format={format} /> : text ?? "–"}</div>
          {row && (
            <div className="ds-stat__change" aria-hidden="true">
              {loading ? <Skeleton line width={120} height={10} /> : error ? <span data-failed title={error}>{error}</span> : (
                <>
                  <Change value={change} lowerIsBetter={lowerIsBetter} />
                  {note && <span title={note}>{note}</span>}
                </>
              )}
            </div>
          )}
        </div>
        {chart && (
          <div className="ds-stat__chart" ref={plot} inert={loading}>
            {chart}
            {loading && <Skeleton className="ds-stat__cover" height="100%" />}
          </div>
        )}
      </div>
    </Card>
  );
}

const css = `
.ds-stat.ds-stat { container-type: inline-size; gap: 4px; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-stat .ui-crdc__head { gap: 8px; }
.ds-stat .ui-crdc__title { min-width: 0; color: var(--ds-muted); }
.ds-stat .ui-crdc__title :is(a, button, span) { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-stat__main { display: grid; gap: 12px; min-width: 0; }
.ds-stat__text { min-width: 0; }
/* A long number gets smaller before it breaks. A digit is about 0.6 of its size wide */
.ds-stat__value { font-size: clamp(15px, calc(100cqi / (var(--n) * 0.62)), 24px); line-height: 32px; font-weight: 500; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ds-stat__change { display: flex; align-items: center; gap: 6px; height: 20px; margin-top: 2px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-stat__change > span:last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-stat__change > .ui-bdgc { flex: none; }
.ds-stat__change > [data-failed] { color: var(--ds-danger); }
.ds-stat__chart { position: relative; min-width: 0; }
.ds-stat__chart[inert] > :not(.ds-stat__cover) { visibility: hidden; }
.ds-stat__chart > .ds-stat__cover { position: absolute; inset: 0; }
/* The card lifts what can be focused above its link by making it relative; the chart's touch area has to stay stretched */
.ds-stat.ds-stat[data-interactive] .ds-stat__chart .ds-trend__touch { position: absolute; cursor: pointer; }
@container (min-width: 240px) {
  .ds-stat[data-layout="inline"] .ds-stat__main { grid-template-columns: minmax(0, 1fr) minmax(0, 40%); align-items: end; }
}
/* One ring, around the card */
.ds-stat .ui-crdc__title :is(a, button):focus-visible::after { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
`;
