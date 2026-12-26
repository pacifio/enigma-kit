"use client";

import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { useNodeBoxes, useSize } from "./measure";
import { curve } from "./path";
import { cx, Style, Wire, WireLayer } from "./ui";

/*
 * The rail of the "Rails and trails" family: the line, the dots and the row they sit in. A 16px dot whose center is
 * 12px from the edge, lanes 16px apart, text 28px in. Rows are .ds-rail__item with a .ds-rail__row inside.
 */

/** Between two lanes, px */
export const LANE = 16;
export type RailLink = {
  /** Ids of two dots */
  from: string;
  to: string;
  /** On the path that counts */
  active?: boolean;
  /** Appears a moment later, while the rows it belongs to are still unfolding */
  late?: boolean;
  /** Leads to something that has just arrived: draws itself from the dot before, once */
  fresh?: boolean;
};

/** Draws the links behind its children, from where the dots really are. Works mirrored, because it measures */
export function Rail({ links, lanes = 1, bare, box, className, children }: { links: RailLink[]; lanes?: number; /** No card behind it: lines stop at the dots instead of passing under them. One lane only */ bare?: boolean; /** Your own ref to the element, for useGlide */ box?: RefObject<HTMLDivElement | null>; className?: string; children: ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const ref = box ?? own;
  const { width, height } = useSize(ref);
  const [dots] = useNodeBoxes(ref, links.map((l) => `${l.from}>${l.to}`).join(), { inStep: true });
  const center = (id: string) => {
    const b = dots.get(id);
    return b && { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  return (
    <div className={cx("ds-rail", className)} ref={ref} data-bare={bare || undefined} style={{ "--rail-text": `${12 + lanes * LANE}px` } as CSSProperties}>
      <Style name="rail">{railCss}</Style>
      <WireLayer width={width} height={height}>
        {[...links].sort((a, b) => Number(!!a.active) - Number(!!b.active)).map((l) => {
          const a = center(l.from);
          const b = center(l.to);
          if (!a || !b) return null;
          const gap = bare ? LANE / 2 : 0;
          const d = a.x === b.x ? `M${a.x} ${a.y + gap}V${b.y - gap}` : `${curve(a, { x: b.x, y: Math.min(b.y, a.y + 26) }, "down")}V${b.y}`;
          return <g key={`${l.from}>${l.to}`} className={l.late ? "ds-rail__late" : undefined}><Wire d={d} active={l.active} draw={l.fresh} light={l.fresh} width={1.5} /></g>;
        })}
      </WireLayer>
      {children}
    </div>
  );
}

export const RailDot = ({ id, lane = 0, children }: { id: string; lane?: number; children: ReactNode }) => (
  <span className="ds-rail__dot" data-node={id} style={{ insetInlineStart: 4 + lane * LANE }}>{children}</span>
);

/** The part of a long list to show: `max` rows around the one that counts, as [from, to). Never hides a single row, its place is taken by the button anyway */
export function around(count: number, at: number, max: number): [number, number] {
  if (count <= max + 1) return [0, count];
  let from = Math.min(Math.max(0, at - Math.floor(max / 2)), count - max);
  let to = from + max;
  if (from === 1) from = 0;
  if (to === count - 1) to = count;
  return [from, to];
}

const railCss = `
.ds-rail { position: relative; margin: 6px 8px; }
.ds-rail ol { list-style: none; margin: 0; padding: 0; }
.ds-rail__item { position: relative; border-radius: var(--ds-radius); }
.ds-rail__row { display: flex; align-items: flex-start; gap: 12px; padding-block: 6px; padding-inline: var(--rail-text) 8px; border-radius: var(--ds-radius); }
/* A badge is 18px high in a 20px line */
.ds-rail__row > .ui-bdgc { margin-top: 1px; }
/* A row that opens something is a button, and looks exactly like the ones that don't */
.ds-rail button.ds-rail__row { appearance: none; box-sizing: border-box; width: 100%; margin: 0; border: 0; background: none; font: inherit; color: inherit; text-align: start; cursor: pointer; }
.ds-rail button.ds-rail__row:hover { background: var(--ds-subtle); }
.ds-rail button.ds-rail__row:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
/* The dot has the card's color behind it, so the line ends at its edge */
.ds-rail__dot { position: absolute; z-index: 1; top: 8px; border-radius: 50%; background: var(--ds-surface); }
.ds-rail[data-bare] .ds-rail__dot { background: none; }
/* Rows fold and move by themselves; a line that eased after them would come loose from its dots */
.ds-rail .ds-wire > path:first-child { transition: none; }
.ds-rail__late { animation: ds-rail-late var(--ds-dur-2) ease var(--ds-dur-2) backwards; }
@keyframes ds-rail-late { from { opacity: 0; } }
@container (max-width: 380px) { .ds-rail__row { gap: 8px; } }
@media (prefers-reduced-motion: reduce) { .ds-rail__late { animation: none; } }
`;
