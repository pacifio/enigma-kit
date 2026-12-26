# Design language

Two libraries went into this kit. They agree on almost everything that matters and differ in surface. This page says what they do, with numbers measured in their MIT source, and which side this kit takes.

## What both get right

1. **Agents are shown working, not thinking.** Steps, tools, files, cost, time. No glowing orb.
2. **Quiet by default.** Gray does nearly all the work. A color means something is live, waits for you, failed or was chosen.
3. **What needs a person is the loudest thing on the screen**, and it is always the same word: Needs you.
4. **Things hold still.** Digits have equal width, rows have fixed heights, axes grow in steps, lists don't reorder under the pointer.
5. **State is a shape as well as a color.** A dashed ring, a check, a cross, a square.
6. **One movement at a time**, and it explains something: where a thing came from, or what it turned into.
7. **Dense but not tight.** 13px text on 20px lines, 28px controls, hairlines instead of boxes.

## affectUI, clean style

White cards on a near-white page, one hairline, almost no shadow.

| | Measured in the 51 free components |
| --- | --- |
| Type | 13px in most places, then 12px for second lines. 15px leads a card, 11px and 10px are for badges and keys |
| Weight | 500 for anything that names something, 400 for the rest. Nothing else |
| Line height | 20px for text, 16px for second lines |
| Corners | 10px cards and menus, 7px controls, 5px chips |
| Control height | 28px, 24px in toolbars, 32px in forms and on touch |
| Gaps | 8px between controls, 6px from icon to label, 12px and 16px inside |
| Icons | 16px and 14px, 1.5px stroke, muted at rest and ink on hover |
| Durations | 160ms and 140ms for most, 120ms for press, 220ms for folds, 320ms for moves, 420ms for lists |
| Easing | `cubic-bezier(0.22, 1, 0.36, 1)`. A spring only for a pop on something chosen |
| Focus | 2px ring, 2px away, only for the keyboard. Text fields get a firmer edge instead |
| Layers | `popover` and `<dialog>` go to the browser's top layer. Inside a component, z-index stays between 1 and 6 |
| Breakpoints | Container queries, mostly between 320px and 560px. A component asks how wide it is, not how wide the screen is |

An **agent** is a 3 × 3 pixel mark made from its id: the same agent looks the same everywhere, at 16px. A **person** next to agents is all nine pixels in ink. No sparkles, no robots.

## affectUI, classic style

The same components on a soft gray tray with a white card inside and actions on the tray. Corners are 7, 10 and 16px. The 51 free files are in `vendor/affectui-classic/` if you prefer it; don't mix the two in one app.

## Beautiful UI

Cooler and a little louder: neutrals with a blue tint, a 1px ring with layered shadows, 14px type with slightly tight tracking, pill buttons, and blue as the color of the main button. Written for Tailwind v4. Corners are 6, 8, 10 and 14px, and its easing is `cubic-bezier(0.23, 1, 0.32, 1)`.

Its best ideas are about content rather than looks: proof before asking for permission, two texts per step (before and during), the sentence first and the chart as evidence, a number inside the progress ring. Each spec in `specs/beautiful-ui/` names the one worth taking.

## What this kit does

| Question | Decision | Why |
| --- | --- | --- |
| Which surface | affectUI clean | 51 of its components ship as source, so new ones have the most neighbors to match |
| Main button | Ink, not blue | Blue already means "live" and "the current path". One color, one meaning |
| Beautiful UI's components | Keep their layout and motion, take this kit's colors | `tokens/bridge-beautiful-ui.css` maps their variable names to these tokens |
| Styling | Plain CSS in the component's file through `<Style>` | It works with and without Tailwind, and a component is one file |
| Who is an agent | The pixel mark | It stays readable at 16px, where marbles and gradients turn to mud |
| Muted text | Darker than both originals | Theirs measure 3.35:1 on white. This kit's reads at 4.9:1. `tokens/affectui-original.css` brings the original back |

## The test

Cover the logo and the text. If you can still tell which agent is stuck, it is right. If the first thing you see is a gradient, it isn't.
