"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Badge, type BadgeTone } from "../components/ui/badge-clean";
import type { RunStatus } from "./model";
import { afterPaint } from "./motion";

/* Small parts every agent component shares: styles, status, the agent's mark, folding, announcements, wires. */

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** A component's own styles, hoisted into <head> once however often it renders (React 19). Name it after the slug */
export const Style = ({ name, children }: { name: string; children: string }) => (
  <style href={`ds-${name}`} precedence="default">
    {children}
  </style>
);

/** Keyframes worked out from data, such as the way of a dot through a chart. They change and go with the component; what is in <Style> stays */
export const Keyframes = ({ children }: { children: string }) => <style>{children}</style>;

/* ---------- Status ---------- */

/** One word and one tone per status, everywhere. "waiting" is always "Needs you": it is a request, not a state */
export const STATUS: Record<RunStatus, { label: string; tone: BadgeTone; color: string }> = {
  queued: { label: "Queued", tone: "neutral", color: "var(--ds-placeholder)" },
  running: { label: "Running", tone: "info", color: "var(--ds-accent)" },
  waiting: { label: "Needs you", tone: "warning", color: "var(--ds-orange)" },
  paused: { label: "Paused", tone: "neutral", color: "var(--ds-muted)" },
  done: { label: "Done", tone: "success", color: "var(--ds-green)" },
  failed: { label: "Failed", tone: "danger", color: "var(--ds-red)" },
  stopped: { label: "Stopped", tone: "neutral", color: "var(--ds-muted)" },
  skipped: { label: "Skipped", tone: "neutral", color: "var(--ds-placeholder)" },
};

export const StatusTag = ({ status, label }: { status: RunStatus; label?: string }) => (
  <Badge tone={STATUS[status].tone} live={status === "running"} dot={status === "waiting"}>
    {label ?? STATUS[status].label}
  </Badge>
);

/** 16px glyph with a different shape per status, so color is never the only signal */
export function StatusGlyph({ status, size = 16, title }: { status: RunStatus; size?: number; title?: string }) {
  const shape: Record<RunStatus, ReactNode> = {
    queued: <circle cx="8" cy="8" r="5.75" strokeDasharray="2.2 2.3" />,
    running: (
      <>
        <circle cx="8" cy="8" r="5.75" opacity={0.22} />
        <path d="M8 2.25A5.75 5.75 0 0 1 13.75 8" />
      </>
    ),
    waiting: (
      <>
        <circle cx="8" cy="8" r="5.75" />
        <path d="M8 5v3.4M8 10.9v.1" />
      </>
    ),
    paused: <path d="M6 5v6M10 5v6" />,
    done: (
      <>
        <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" opacity={0.18} />
        <path d="M5.2 8.2 7.1 10.1 10.9 6" />
      </>
    ),
    failed: (
      <>
        <circle cx="8" cy="8" r="6.5" fill="currentColor" stroke="none" opacity={0.16} />
        <path d="m5.9 5.9 4.2 4.2M10.1 5.9l-4.2 4.2" />
      </>
    ),
    stopped: <rect x="4.75" y="4.75" width="6.5" height="6.5" rx="1.25" />,
    skipped: <path d="M4.5 8h7" />,
  };
  return (
    <>
      <Style name="glyph">{glyphCss}</Style>
      <svg
        className="ds-glyph" data-spin={status === "running" || undefined} width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"
        style={{ color: STATUS[status].color }} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}
      >
        {shape[status]}
      </svg>
    </>
  );
}
const glyphCss = `
.ds-glyph { flex: none; display: block; }
/* The whole glyph turns, its ring is round anyway. Turning only the arc inside would lay out the page anew in every frame */
.ds-glyph[data-spin] { animation: ds-glyph-spin 900ms linear infinite; }
@keyframes ds-glyph-spin { to { transform: rotate(1turn); } }
@media (prefers-reduced-motion: reduce) { .ds-glyph[data-spin] { animation: none; } }
`;

/* ---------- Who ---------- */

/** Same id, same mark as Avatar's `kind="agent"` – the pattern function is affectUI's (MIT, © Florian Höller) */
export function markCells(id: string): number[] {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  for (let k = 0; k < 64; k++) {
    const bits = (h >> (k % 26)) & 63;
    const cells = [0, 1, 2].flatMap((r) => {
      const a = (bits >> (r * 2)) & 1;
      return [a, (bits >> (r * 2 + 1)) & 1, a];
    });
    if (cells.filter(Boolean).length >= 5) return cells;
    h = (h * 1103515245 + 12345) >>> 0;
  }
  return [1, 0, 1, 0, 1, 0, 1, 0, 1];
}
const EVERY = Array<number>(9).fill(1);
/** An element name of its own: as a span or an i, the mark would be hit by the rules that components have for theirs */
const Mark = "ds-mark" as "span";
const at = (i: number) => [2.5 + (i % 3) * 4, 2.5 + Math.floor(i / 3) * 4];
/** The squares as one shape, to cut the wave out of */
const cut = (cells: number[]) => `path("${cells.map((on, i) => (on ? `M${at(i)[0] + 0.6} ${at(i)[1]}h1.8a.6 .6 0 0 1 .6 .6v1.8a.6 .6 0 0 1-.6 .6h-1.8a.6 .6 0 0 1-.6-.6v-1.8a.6 .6 0 0 1 .6-.6z` : "")).join("")}")`;

/**
 * The bare 16px mark for rows, headers and wires; use Avatar kind="agent" where it needs a tile. An agent is always
 * its own mark – never a sparkle or a robot. A person beside agents is all nine squares in the ink color.
 *
 * While it works, a wave runs over the squares. That is one striped band sliding along behind a cutout, and not nine
 * squares that each fade: every animated square is a layer the browser sorts again in each frame in which anything on
 * the page changes, and thirty marks made two hundred of them.
 */
export function AgentMark({ id, name, color = "var(--ds-accent)", working, person, size = 16 }: { id: string; name?: string; color?: string; working?: boolean; person?: boolean; size?: number }) {
  const cells = person ? EVERY : markCells(id || "agent");
  // The style stands next to the drawing: React lifts it into the head only from outside an svg
  return (
    <>
      <Style name="mark">{markCss}</Style>
      <Mark className="ds-mark" data-working={working || undefined} style={{ width: size, height: size, color: person ? "var(--ds-ink)" : color }} role={name ? "img" : undefined} aria-label={name} aria-hidden={name ? undefined : true}>
        <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          {cells.map((on, i) => ((on || working) ? <rect key={i} data-on={on ? "" : undefined} x={at(i)[0]} y={at(i)[1]} width={3} height={3} rx={0.6} /> : null))}
        </svg>
        {working && <Mark className="ds-mark__wave" style={{ clipPath: cut(cells), scale: size === 16 ? undefined : size / 16 }} />}
      </Mark>
    </>
  );
}
const markCss = `
.ds-mark { position: relative; flex: none; display: block; }
.ds-mark > svg { display: block; }
.ds-mark rect:not([data-on]) { opacity: 0.16; }
.ds-mark[data-working] rect[data-on] { opacity: 0; }
.ds-mark__wave { position: absolute; top: 0; left: 0; width: 16px; height: 16px; overflow: hidden; transform-origin: 0 0; }
/* A turn is 40px long, so the next diagonal follows a tenth of a turn later */
.ds-mark__wave::before { --ds-mark-low: color-mix(in srgb, currentColor 20%, transparent); --ds-mark-high: color-mix(in srgb, currentColor 90%, transparent); --ds-mark-mid: color-mix(in srgb, currentColor 30%, transparent); content: ""; position: absolute; top: 0; left: -40px; width: 56px; height: 16px; background: repeating-linear-gradient(135deg, currentColor 0, var(--ds-mark-high) 3.54px, var(--ds-mark-mid) 10.6px, var(--ds-mark-low) 14.14px, var(--ds-mark-mid) 17.68px, var(--ds-mark-high) 24.75px, currentColor 28.28px); animation: ds-mark 1.2s linear infinite; }
@keyframes ds-mark { to { transform: translateX(40px); } }
@media (prefers-reduced-motion: reduce) { .ds-mark__wave { display: none; } .ds-mark[data-working] rect[data-on] { opacity: 1; } }
`;

/* ---------- Bars ---------- */

/**
 * The filled part of a bar. It goes into a rounded track with overflow: hidden and slides in from the start, whole and
 * with its round end. A width that grows looks the same, but lays out the page anew in each frame on its way
 */
export const Fill = ({ share, className }: { /** 0 to 1 */ share: number; className?: string }) => (
  <>
    <Style name="fill">{fillCss}</Style>
    <i className={cx("ds-fill", className)} style={{ "--fill": `${(Math.min(1, Math.max(0, share || 0)) * 100).toFixed(2)}%` } as CSSProperties} />
  </>
);
const fillCss = `
.ds-fill { display: block; height: 100%; border-radius: inherit; transform: translateX(calc(var(--fill) - 100%)); transition: transform var(--ds-dur-4) var(--ds-ease), background-color var(--ds-dur-2) ease; }
.ds-fill:dir(rtl) { transform: translateX(calc(100% - var(--fill))); }
@media (prefers-reduced-motion: reduce) { .ds-fill { transition: none; } }
`;

/* ---------- Folding ---------- */

/** Height glides open and shut; closed content can't be focused or read out */
export function Fold({ open, children, id, className }: { open: boolean; children: ReactNode; id?: string; className?: string }) {
  return (
    <div className={cx("ds-fold", className)} id={id} data-open={open || undefined} inert={!open}>
      <Style name="fold">{foldCss}</Style>
      <div className="ds-fold__clip">{children}</div>
    </div>
  );
}
const foldCss = `
/* minmax(0, 1fr): a plain column would grow with a long word inside and push the card apart */
.ds-fold { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: 0fr; opacity: 0; transition: grid-template-rows var(--ds-dur-3) var(--ds-ease), opacity var(--ds-dur-2) ease; }
.ds-fold[data-open] { grid-template-rows: 1fr; opacity: 1; }
.ds-fold__clip { min-height: 0; overflow: clip; }
/* Focus rings of what's inside must not be cut off once it stands open */
.ds-fold[data-open] > .ds-fold__clip { overflow-clip-margin: 4px; }
@media (prefers-reduced-motion: reduce) { .ds-fold { transition: none; } }
`;

export const Chevron = ({ open }: { open?: boolean }) => (
  <svg width={12} height={12} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    style={{ flex: "none", transform: open ? "rotate(90deg)" : undefined, transition: "transform var(--ds-dur-2) var(--ds-ease)" }}>
    <path d="m4.5 3 3 3-3 3" />
  </svg>
);

/* ---------- Screen readers ---------- */

export const Hidden = ({ children }: { children: ReactNode }) => <span style={hidden}>{children}</span>;
const hidden: CSSProperties = { position: "absolute", width: 1, height: 1, margin: -1, padding: 0, overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap", border: 0 };

/**
 * Says what changed, politely and not too often. Give it a sentence built from states ("2 running, 1 needs you"),
 * never from a clock or a streaming text – that would read out every second.
 */
export function Announce({ children, wait = 700 }: { children: string; wait?: number }) {
  const [said, setSaid] = useState("");
  const first = useRef(true);
  useEffect(() => {
    // Nothing on the first render: the page itself is being read then
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => setSaid(children), wait);
    return () => clearTimeout(t);
  }, [children, wait]);
  return (
    <span role="status" aria-live="polite" style={hidden}>
      {said}
    </span>
  );
}

/* ---------- Wires ---------- */

/** The layer connectors are drawn on: behind the cards, never in the way of the pointer */
export function WireLayer({ width, height, z, children }: { width: number; height: number; /** Above other layers in the same box */ z?: number; children: ReactNode }) {
  const svg = useRef<SVGSVGElement>(null);
  // Taken off by hand, a second render of every diagram would be too much for it. React leaves it off, because it never changes
  useEffect(() => afterPaint(() => svg.current?.removeAttribute("data-fresh")), []);
  return (
    <svg ref={svg} width={width} height={height} data-fresh="" aria-hidden="true" style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "visible", zIndex: z }}>
      <Style name="wire">{wireCss}</Style>
      {children}
    </svg>
  );
}

/**
 * One connector. `active` colors the current path; `light` sends a glint along it once (give a new `lightKey` per
 * event); `dashed` is planned, optional or left behind. `draw` lets it grow from its start once, when it first shows.
 * Together with `light` the glint runs at its tip. `delay` holds both back by so many ms.
 */
export function Wire({ d, active, light, lightKey, lightColor = "var(--ds-wire-active)", draw, delay, dashed, muted, color, width = 1.25 }: { d: string; active?: boolean; light?: boolean; lightKey?: string | number; lightColor?: string; draw?: boolean; delay?: number; dashed?: boolean; muted?: boolean; color?: string; width?: number }) {
  return (
    <g className="ds-wire" style={{ ...(delay ? { "--wire-delay": `${delay}ms` } : undefined), color: color ?? (active ? "var(--ds-wire-active)" : "var(--ds-wire)"), opacity: muted ? 0.45 : undefined } as CSSProperties}>
      {/* The path is given twice: the attribute draws it everywhere, the CSS property lets browsers that can glide it along with the cards */}
      <path d={d} style={{ d: `path("${d}")` } as CSSProperties} fill="none" stroke="currentColor" strokeWidth={width} strokeDasharray={dashed ? "3 4" : undefined} strokeLinecap="round" className={draw && !dashed ? "ds-wire-draw" : undefined} pathLength={draw && !dashed ? 1 : undefined} />
      {light && <path key={lightKey} className="ds-wire-light" d={d} fill="none" stroke={lightColor} strokeWidth={width + 0.75} strokeLinecap="round" pathLength={1} />}
    </g>
  );
}
const wireCss = `
.ds-wire { transition: color var(--ds-dur-3) ease, opacity var(--ds-dur-3) ease; }
.ds-wire > path:first-child { transition: d var(--ds-dur-4) var(--ds-ease); }
[data-fresh] > .ds-wire > path:first-child, [data-fresh] > g > .ds-wire > path:first-child { transition: none; }
/* A dash can't be moved without drawing it anew in each frame. So it ends where it is out of sight, and not when the ease has run out */
.ds-wire-light { stroke-dasharray: 0.18 1; stroke-dashoffset: 0.18; animation: ds-wire-light 480ms cubic-bezier(0.3, 0.85, 0.75, 1) var(--wire-delay, 0ms) both; }
@keyframes ds-wire-light { 0% { stroke-dashoffset: 0.18; } 80% { opacity: 1; } 100% { stroke-dashoffset: -0.965; opacity: 0; } }
/* The dash is longer than the line, so its tip keeps step with the glint. Afterwards there is no dash at all */
.ds-wire-draw { animation: ds-wire-draw 480ms cubic-bezier(0.3, 0.85, 0.75, 1) var(--wire-delay, 0ms) backwards; }
@keyframes ds-wire-draw { from { stroke-dasharray: 1.2 1.2; stroke-dashoffset: 1.2; } to { stroke-dasharray: 1.2 1.2; stroke-dashoffset: 0.055; } }
@media (prefers-reduced-motion: reduce) {
  .ds-wire-draw { animation: none; }
  .ds-wire > path:first-child { transition: none; }
  .ds-wire-light { animation: none; opacity: 0; }
}
`;
