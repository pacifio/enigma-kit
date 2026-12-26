# Motion

Movement answers one of three questions: where did this come from, what did it turn into, is something still working. If it answers none of them, leave it out.

## Values

| Token | | For |
| --- | --- | --- |
| `--ds-dur-1` | 120ms | Hover and press |
| `--ds-dur-2` | 160ms | Fades, chevrons, tooltips |
| `--ds-dur-3` | 220ms | Menus, folds, a highlight that slides |
| `--ds-dur-4` | 320ms | Cards that move, panels that resize |
| `--ds-dur-5` | 420ms | A list coming in, with 30 to 60ms between rows |
| `--ds-ease` | `cubic-bezier(0.22, 1, 0.36, 1)` | Everything that enters, glides or changes shape |
| `--ds-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | A small pop on something a person just chose. Never on something that travels |

In JavaScript the same values are `DUR`, `EASE` and `SPRING`.

## Patterns

| Name | What it does | How |
| --- | --- | --- |
| Rise | Comes in from 4px below while fading in | `@keyframes` with `transform` and `opacity`, 320ms |
| Pop | A check or badge grows from 0.86 to 1 | `--ds-spring`, 220ms, once |
| Glide | A thing moves to its new place | `useGlide(ref)` and `data-glide="id"` |
| Fold | Height opens and shuts | `<Fold open>` |
| Morph | One thing turns into another, such as a card into a line | Same element, same key. Change its content inside a `Fold` |
| Light | One glint runs along a wire when something is passed on | `<Wire light lightKey={eventId}>` |
| Twinkle | The pixels of a working agent fade in turn | `<AgentMark working>` |
| Roll | A number counts to its new value | `useRolling` |
| Sheen | A soft band passes over text that is being worked on | A moving `background-position`. See `thinking-loader-clean` |

## Rules

- **One thing at a time.** One working animation per card. A list of ten running agents shows ten marks and nothing else that moves.
- **Only `transform` and `opacity`** for things that repeat or are many. Height and width are fine once, on one element.
- **Movement can be interrupted.** `useGlide` starts from where a thing is right now. CSS transitions do that by themselves, `@keyframes` don't.
- **Leaving is faster than coming**, and never delays the next thing.
- **Nothing animates when the page loads**, except the rows of a list that has just arrived.
- **Time and data don't animate.** A bar that grows with the clock is moved by the clock.
- **Never delay an action for an animation.** The click works on the first frame.

## Reduced motion

Some people get sick from movement. With `prefers-reduced-motion: reduce`:

- Nothing travels, scales or loops. Fades under 200ms may stay.
- The state still changes and is still visible: the row is in its new place, the mark is filled, the word is different.
- Nothing plays by itself. Decks stand still, replays wait for a click.

The kernel's parts already do this. Your own CSS needs its own block:

```css
@media (prefers-reduced-motion: reduce) {
  .ds-example__row { animation: none; }
}
```

In JavaScript: `useReducedMotion()` while rendering, `prefersReducedMotion()` in a handler.
