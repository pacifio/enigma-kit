"use client";

import { useId, useRef, type CSSProperties, type ReactNode } from "react";
import { Announce, cx, formatBytes, formatPercent, Hidden, isNarrow, linear, RowGap, Style, TABLE_HEAD, TABLE_ROW, TABLE_ROW_TALL, TableStyle, useControllable, useRowWindow, useSize } from "@/kernel";
import { Badge, type BadgeTone } from "./badge-clean";
import { Card } from "./card-clean";
import { SegmentedControl } from "./segmented-control-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Model Fit – which local models fit into the memory of this machine, before anybody downloads one.
 * Built for this kit from specs/components/model-fit.md.
 *
 * What a model needs is an estimate until somebody measured it, so it says "about" in the head, in every number and in
 * the line below that writes the sum down. The grey track of a bar is the free memory itself, at the same place in every
 * row and for every quantization: only the bars move, and what doesn't fit sticks out. The order never changes.
 */

export type FitQuant = { id: string; label: string; /** Per parameter */ bits: number };
export type FitModel = {
  id: string;
  name: string;
  /** In billions */
  params: number;
  /** How much it can read at once: "128K" */
  context?: string;
  /** 16px. The caller's own */
  icon?: ReactNode;
  /** Measured GB by the id of the quantization. It takes the place of the estimate */
  sizes?: Record<string, number>;
};
export type FitMachine = {
  name: string;
  /** The chip or the card */
  detail?: string;
  /** GB */
  total: number;
  /** GB left for a model, without what the system and other programs take */
  free: number;
  icon?: ReactNode;
};

export type ModelFitProps = {
  machine: FitMachine;
  /** In your order. It stays */
  models: FitModel[];
  quants?: FitQuant[];
  quant?: string;
  defaultQuant?: string;
  onQuantChange?: (quant: string) => void;
  /** Rows before the table scrolls */
  visibleRows?: number;
  loading?: boolean;
  emptyText?: string;
  className?: string;
};

export const QUANTS: FitQuant[] = [{ id: "q4", label: "Q4", bits: 4 }, { id: "q5", label: "Q5", bits: 5 }, { id: "q8", label: "Q8", bits: 8 }, { id: "f16", label: "F16", bits: 16 }];
/** GB for the text it is reading. A short chat; a full context window takes several times that */
export const CONTEXT_ROOM = 0.6;
/** About how much memory a model takes, in GB: billions of parameters × bits ÷ 8, plus room for the context */
export const estimateSize = (params: number, bits: number) => (params * bits) / 8 + CONTEXT_ROOM;

/** From here on the machine has little left for anything else, and a long text may be too much */
const TIGHT = 0.8;
export type Fit = {
  /** GB. NaN if nobody knows */
  needs: number;
  estimated: boolean;
  answer: "fits" | "tight" | "short" | "unknown";
  /** GB. 0 if it fits */
  missing: number;
};
/** Whether a model fits. Measured sizes win over the estimate */
export function fitOf(model: FitModel, quant: FitQuant, free: number): Fit {
  const measured = model.sizes?.[quant.id];
  const estimated = measured === undefined;
  const needs = estimated ? estimateSize(model.params, quant.bits) : measured;
  if (!Number.isFinite(needs) || !Number.isFinite(free)) return { needs, estimated, answer: "unknown", missing: 0 };
  return { needs, estimated, answer: needs > free ? "short" : needs > free * TIGHT ? "tight" : "fits", missing: Math.max(0, needs - free) };
}

const TONE: Record<Fit["answer"], BadgeTone> = { fits: "success", tight: "warning", short: "danger", unknown: "neutral" };
const gb = (n: number) => (Number.isFinite(n) ? formatBytes(n * 1e9) : "–");
/** Up, so that a model never lacks "0 bytes", or less than it does */
const lacks = (n: number) => gb(Math.max(0.1, Math.ceil(n * 10 - 1e-6) / 10));
/** How far the bars reach, in free memories */
const REACH = 1.6;

export function ModelFit({ machine, models, quants = QUANTS, quant: quantProp, defaultQuant, onQuantChange, visibleRows = 8, loading, emptyText = "No models yet. Each one is held against the free memory of this machine.", className }: ModelFitProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const narrow = isNarrow(width);
  // Fixed columns, or the free memory would end at another place in every row
  const height = narrow ? TABLE_ROW_TALL : TABLE_ROW;
  const [picked, setPicked] = useControllable(quantProp, defaultQuant ?? quants[0]?.id ?? "", onQuantChange);
  const quant = quants.find((q) => q.id === picked) ?? quants[0] ?? QUANTS[0];
  const { free, total } = machine;
  const fits = models.map((m) => fitOf(m, quant, free));
  const list = useRowWindow(box, models.length, height);
  const x = linear([0, Math.max(0.001, free) * REACH], [0, 100], true);

  const count = (a: Fit["answer"]) => fits.filter((f) => f.answer === a).length;
  const [fine, tight, short, open] = [count("fits"), count("tight"), count("short"), count("unknown")];
  const summary = [fine && `${fine} ${fine === 1 ? "fits" : "fit"}`, tight && `${tight} ${tight === 1 ? "is" : "are"} tight`, short && `${short} ${short === 1 ? "doesn't" : "don't"} fit`, open && `${open} unknown`].filter(Boolean).join(", ");
  const guess = fits.some((f) => f.estimated);
  const empty = !models.length;
  const scrolls = models.length > visibleRows;

  return (
    <Card as="section" ref={root} className={cx("ds-fit", className)} aria-labelledby={uid} aria-busy={loading || undefined}>
      <Style name="model-fit">{css}</Style>
      <TableStyle />
      <header>
        <div>
          <h3 id={uid} title={[machine.name, machine.detail].filter(Boolean).join(", ")}>{machine.icon && <i aria-hidden="true">{machine.icon}</i>}<span>{machine.name}</span>{machine.detail && <em>{machine.detail}</em>}</h3>
          <p>{Number.isFinite(free) ? `${gb(free)} free${Number.isFinite(total) ? ` of ${gb(total)}` : ""}` : "Free memory unknown"}{!loading && summary && `. ${quant.label}: ${summary}`}</p>
        </div>
        {quants.length > 1 && <SegmentedControl size="sm" aria-label="Quantization" options={quants.map((q) => ({ value: q.id, label: q.label }))} value={quant.id} onChange={setPicked} />}
      </header>
      {empty ? (loading ? <div className="ds-table__wait ds-fit__wait">{[44, 36, 52, 40].map((w) => <Skeleton key={w} line={TABLE_ROW} width={`${w}%`} />)}</div> : <p className="ds-table__empty">{emptyText}</p>) : (
        <>
          <div className="ds-fit__body" style={{ height: TABLE_HEAD + Math.min(visibleRows, models.length) * height }}>
            <div
              className="ds-table" ref={box} data-narrow={narrow || undefined} onScroll={list.onScroll} style={{ "--cols": narrow ? "minmax(0, 1fr) 116px" : "minmax(0, 1.3fr) 104px minmax(0, 1fr) 136px" } as CSSProperties}
              {...(scrolls && { tabIndex: 0, role: "group", "aria-labelledby": uid })}
            >
              <div className="ds-table__in">
                <table role="table" aria-labelledby={uid} aria-rowcount={models.length + 1}>
                  <thead role="rowgroup">
                    <tr role="row" aria-rowindex={1}>
                      <th role="columnheader" scope="col">Model</th>
                      <th role="columnheader" scope="col" data-numeric="">{guess ? "Needs about" : "Needs"}</th>
                      <th role="columnheader" scope="col">Of the free {gb(free)}</th>
                      <th role="columnheader" scope="col">Fits</th>
                    </tr>
                  </thead>
                  <tbody role="rowgroup">
                    {list.slots.map((slot) => {
                      if (typeof slot !== "number") return <RowGap key={`gap${slot.from}`} height={slot.rows * height} />;
                      const [m, f] = [models[slot], fits[slot]];
                      const more = [Number.isFinite(m.params) && `${m.params}B`, m.context && `${m.context} context`].filter(Boolean).join(", ");
                      return (
                        <tr key={m.id} role="row" aria-rowindex={slot + 2} data-index={slot} data-answer={f.answer}>
                          <th role="rowheader" scope="row" title={[m.name, more].filter(Boolean).join(", ")}>{m.icon && <i aria-hidden="true">{m.icon}</i>}<span>{m.name}</span><em>{narrow && Number.isFinite(m.params) ? `${m.params}B` : more}</em></th>
                          <td role="cell" data-numeric="" title={f.estimated ? "Estimated" : "Measured"}>{f.estimated && f.answer !== "unknown" && <span className="ds-fit__about" aria-hidden="true">≈</span>}{gb(f.needs)}</td>
                          <td role="cell" data-bar="">
                            <span className="ds-fit__bar" aria-hidden="true" data-cut={f.needs > free * REACH || undefined}>
                              {f.answer !== "unknown" && <i style={{ transform: `scaleX(${x(f.needs) / 100})` }} />}
                              <b style={{ insetInlineStart: `${100 / REACH}%` }} />
                            </span>
                            {f.answer !== "unknown" && <Hidden>{free > 0 ? formatPercent(f.needs / free) : "Nothing free"}</Hidden>}
                          </td>
                          <td role="cell" data-verdict=""><Badge tone={TONE[f.answer]}>{{ fits: "Fits", tight: "Fits, but tight", short: `${lacks(f.missing)} missing`, unknown: "Unknown" }[f.answer]}</Badge></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <p className="ds-table__foot ds-fit__foot">{guess ? `≈ is an estimate: parameters × ${quant.bits} bits ÷ 8, plus ${gb(CONTEXT_ROOM)} for a short chat. Long texts need more.` : "Measured with these files. Long texts need more."}</p>
        </>
      )}
      <Announce>{loading || empty ? "" : `${quant.label}: ${summary}`}</Announce>
    </Card>
  );
}

const css = `
.ds-fit.ds-fit { container-type: inline-size; gap: 0; padding: 0; overflow: clip; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-fit :is(h3, header p) { margin: 0; }
.ds-fit i { font-style: normal; }
.ds-fit header { display: flex; align-items: center; gap: 8px 16px; padding: 10px 12px 10px 16px; }
.ds-fit header > div:first-child { flex: 1; min-width: 0; }
.ds-fit header p { font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-fit h3 { display: flex; align-items: center; gap: 6px; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-fit :is(h3, tbody th) > i { flex: none; display: grid; place-items: center; width: 16px; height: 16px; }
.ds-fit h3 > span { flex: 0 1 auto; }
.ds-fit :is(h3, tbody th) > :is(span, em) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-fit em { font-style: normal; font-weight: 400; color: var(--ds-muted); }
.ds-fit tbody th { gap: 6px; }
.ds-fit tbody th > em { flex: 0 99 auto; font-size: 12px; }
.ds-fit__body { border-top: 0.5px solid var(--ds-border); }
.ds-fit .ds-table:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-fit .ds-table:not([data-narrow]) [data-numeric] { padding-inline-end: 16px; }
.ds-fit__about { margin-inline-end: 3px; color: var(--ds-muted); }
.ds-fit [data-answer] { --fit: var(--ds-green); }
.ds-fit [data-answer="tight"] { --fit: var(--ds-orange); }
.ds-fit [data-answer="short"] { --fit: var(--ds-red); }
.ds-fit__bar { position: relative; display: block; flex: 1; height: 6px; border-radius: 3px; overflow: hidden; }
/* The free memory: the track ends where it ends */
.ds-fit__bar::before { content: ""; position: absolute; inset: 0; inset-inline-end: ${100 - 100 / REACH}%; background: var(--ds-subtle-strong); }
.ds-fit__bar > i { position: absolute; inset: 0; border-radius: 3px; background: var(--fit); transform-origin: left; transition: transform var(--ds-dur-4) var(--ds-ease), background-color var(--ds-dur-2) ease; }
.ds-fit:dir(rtl) .ds-fit__bar > i { transform-origin: right; }
/* What sticks out is striped, so it is another thing also without the red */
.ds-fit__bar > b { position: absolute; inset-block: 0; inset-inline-end: 0; border-inline-start: 2px solid var(--ds-surface); background: repeating-linear-gradient(115deg, transparent 0 3px, var(--ds-surface) 3px 5px); }
.ds-fit__bar[data-cut] { mask-image: linear-gradient(to right, black calc(100% - 28px), transparent); }
.ds-fit:dir(rtl) .ds-fit__bar[data-cut] { mask-image: linear-gradient(to left, black calc(100% - 28px), transparent); }
.ds-fit .ds-fit__foot { margin-block-end: 0; padding-block: 8px; text-wrap: pretty; }
.ds-fit__wait { padding-bottom: 8px; }
.ds-fit .ds-table[data-narrow] thead th:not(:first-child, :last-child) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.ds-fit .ds-table[data-narrow] thead tr { justify-content: space-between; }
.ds-fit .ds-table[data-narrow] tbody tr > th { grid-area: 1 / 1; }
.ds-fit .ds-table[data-narrow] tbody tr > [data-verdict] { grid-area: 1 / 2; justify-content: flex-end; }
.ds-fit .ds-table[data-narrow] tbody tr > [data-bar] { grid-area: 2 / 1; }
.ds-fit .ds-table[data-narrow] tbody tr > [data-numeric] { grid-area: 2 / 2; }
@container (max-width: 480px) { .ds-fit header { flex-direction: column; align-items: stretch; } .ds-fit header p { min-height: 32px; } }
@media (prefers-reduced-motion: reduce) { .ds-fit__bar > i { transition: none; } }
`;
