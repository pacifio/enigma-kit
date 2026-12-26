# Definition of done

A component is finished when every line here is true. The first block is checked by `npm run check -- <slug>`; the rest needs eyes and hands.

## A script checks this

- [ ] It is at the path its spec names, starts with `"use client";` if it uses hooks, and exports the component and its `…Props`
- [ ] It imports only from React, `@/kernel`, this kit's own components and Hugeicons
- [ ] Colors, shadows and fonts are `--ds-*` tokens. Type sizes are on the scale, weights are 400 and 500
- [ ] Every selector has a `.ds-…` class, so it can't touch anything else on the page
- [ ] What moves has a `prefers-reduced-motion` rule. What can be focused has a `:focus-visible` style
- [ ] No timers, no `Date.now()`, no fetching: time comes from the kernel's clock or a `now` prop, data from props
- [ ] There is a demo and a test

## It works

- [ ] Every point under "Done when" in the spec has a test or was tried by hand, and you can say which
- [ ] Every state exists: empty, loading, one item, too many items, failed, very long text, and each status in the spec
- [ ] Every callback is wired in the demo. A button without a handler isn't rendered
- [ ] What can be controlled (`open`, `selected`, `folded`) also works without being controlled
- [ ] An action that takes time shows it, can't be sent twice, and says why it failed
- [ ] Keys, ids and `data-glide` ids stay the same for as long as the thing exists

## It works for everyone

- [ ] Everything a pointer can do, the keyboard can do. A list, tree or grid is one tab stop with arrow keys inside
- [ ] Focus is visible, never lost and never moved without a reason
- [ ] Color is never the only signal: there is a word, a shape or a position as well
- [ ] Changes are announced as sentences ("2 running, 1 needs you"), not on every tick
- [ ] With reduced motion it is still clear what changed

## It looks right

Take pictures with `npm run shots -- <slug>` and again with `--width 380`, then look at them.

- [ ] Light and dark, both at full width and at 380px. Nothing is cut off, nothing scrolls sideways
- [ ] Color only where something is live, waiting, broken or chosen
- [ ] Nothing jumps when data arrives: numbers have equal digits, places are kept
- [ ] One thing moves at a time
- [ ] It looks like the neighbors in the gallery. Put it next to two of them and compare spacing, type and shadow
- [ ] `npm run perf -- <slug>` shows next to no work while nothing happens. `docs/performance.md` says what usually causes it
- [ ] Every fact is shown once. No count next to the thing it counts

## Leave it tidy

- [ ] `npm run verify` passes
- [ ] The file starts with a comment that says what the component is for and what was hard about it
- [ ] Anything you left out is written in the spec under "Open", with the reason
