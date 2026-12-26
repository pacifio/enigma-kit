# One-off scenes

Scenes with one idea of their own: a pill that becomes a panel, a live browser, a voice call, a baton. They share little code, so this page is about judgement.

## Rules

- **Say it in words first.** Each of these has a plain version: "Scout is on step 3 of 5, 40 seconds left". Build that line, then the picture around it. With reduced motion or a screen reader, the line is what people get.
- **One element that changes size**, not two that fade into each other. Shared parts (a logo, a mark, a title) keep their `data-glide` id and travel.
- **Drive it from a value.** Live, replay and tests use the same component with another `now` or `progress`.
- **Slots for the real thing.** A video, a canvas or an iframe comes from the caller; you draw the frame, the pointer and the controls.
- **One thing moves.** If the pill changes width, nothing else in it animates.
- Taking over from an agent works at once. The screen changes on the click, the backend confirms after.
- Decoration is `aria-hidden` and never carries information of its own.

## Skeleton: a pill whose width follows its text

Measuring the new label before showing it lets the width glide. `width: auto` can't.

```tsx
"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { AgentMark, Style } from "@/kernel";

export function Pill({ agent, label }: { agent: { id: string; name: string; color?: string }; label: string }) {
  const ruler = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number>();
  useLayoutEffect(() => setWidth(Math.ceil(ruler.current!.getBoundingClientRect().width)), [label]);
  return (
    <div className="ds-pill">
      <Style name="pill">{css}</Style>
      <AgentMark id={agent.id} color={agent.color} working />
      <span className="ds-pill__text" style={{ width }}><span key={label}>{label}</span></span>
      <span className="ds-pill__ruler" ref={ruler} aria-hidden="true">{label}</span>
    </div>
  );
}
const css = `
.ds-pill { position: relative; display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px 0 10px; border-radius: 16px; background: var(--ds-surface); box-shadow: var(--ds-shadow-popover); }
.ds-pill__text { overflow: hidden; white-space: nowrap; transition: width var(--ds-dur-4) var(--ds-ease); }
.ds-pill__text > span { display: inline-block; animation: ds-pill-in var(--ds-dur-2) ease both; }
.ds-pill__ruler { position: absolute; visibility: hidden; white-space: nowrap; }
@keyframes ds-pill-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .ds-pill__text { transition: none; } .ds-pill__text > span { animation: none; } }
`;
```

## Traps

- Steps that change faster than people read. Change the label at most every 400ms and skip the ones in between.
- Estimates that jump. Print a new time left only when it differs by more than a tenth, and round it: "about 2 minutes".
- Audio or video levels in React state. Draw them on a canvas from a buffer; React hears only "speaking" and "silent".
- Apple's window chrome or anyone's logo as decoration.

## The 10 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 67 | [Agent Group](../../specs/components/agent-group.md) | 2 | M | `useControllable`, `Fold`, `AgentMark`, `StatusGlyph` |
| 68 | [Agent Island](../../specs/components/agent-island.md) | 2 | M | `useControllable`, `formatClock`, `AgentMark`, `StatusGlyph` |
| 69 | [Computer Use](../../specs/components/computer-use.md) | 2 | L | `StatusGlyph`, `AgentMark`, `prefersReducedMotion` |
| 114 | [Run Transit](../../specs/components/run-transit.md) | 3 | S | `formatDuration`, `AgentMark`, `linear` |
| 115 | [Project Card](../../specs/components/project-card.md) | 3 | M | `Fold`, `useControllable`, `formatPercent`, `StatusGlyph` |
| 116 | [Voice Session](../../specs/components/voice-session.md) | 3 | L | `useNow`, `formatClock`, `formatDuration`, `AgentMark` |
| 152 | [Handoff Relay](../../specs/components/handoff-relay.md) | 4 | M | `useNow`, `formatDuration`, `AgentMark`, `StatusGlyph` |
| 153 | [Self-Review Loop](../../specs/components/self-review-loop.md) | 4 | L | `smoothPath`, `useRoving`, `StatusGlyph` |
| 154 | [Agent Finder](../../specs/components/agent-finder.md) | 4 | XL | `useRoving`, `useDrag`, `formatCount`, `formatCost` |
| 156 | [Agent Gallery](../../specs/blocks/agent-gallery.md) | 5 | M | `useRoving`, `useGlide`, `prefersReducedMotion` |
