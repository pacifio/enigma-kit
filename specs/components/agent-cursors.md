# Agent Cursors

Agents working in a document like teammates in a multiplayer editor – live pointers with names, suggestions typed letter by letter and comments beside the page

| | |
| --- | --- |
| Family | [Text that streams or changes](../../docs/engines/stream.md) |
| Order | 145 of 174, wave 4 |
| Size | XL |
| Build at | `src/components/ui/agent-cursors.tsx` |
| Demo at | `src/gallery/demos/agent-cursors.tsx` |
| Kernel | `useWordStream`, `prefersReducedMotion`, `AgentMark` |
| Compose from | `popover`, `tooltip`, `badge` |
| Reference | `reference/affectui/references/items/agent-cursors-clean.md` – what the data looks like, edge cases, keyboard |
| Official source | affectUI Pro: `npx shadcn@latest add @affectui/agent-cursors-clean` with a license |

## How to build it

Pointers over a document. Anchor every pointer to a text offset, not to pixels: resolve it with a Range and getClientRects after layout, and again on resize. Glide pointers with transforms; never animate left and top. Suggestions are marks inside the text (struck and underlined) that a reader can accept one by one; applying one shifts the offsets of the others in the same block. Following an agent means the others fade and the page scrolls with it, until the person scrolls.

## States to design

- Empty, loading, one item, far too many items, very long text

## Done when

- [ ] Text wraps differently and every pointer still sits on its word
- [ ] With reduced motion pointers jump and nothing types itself
- [ ] Everything in `docs/definition-of-done.md` holds

## Keyboard in the reference

- Tab: Moves to the faces in the header, then from suggestion to suggestion – a focused suggestion opens its window
- Enter / Space: On a face: follow that agent, or stop following
- Esc: Closes the window of a suggestion

## Open

- **A suggestion's window opens on Enter, Space or a click, not on focus** as in the reference. The window takes the focus, so it would catch everyone who only tabs past.
- **Text and code only.** Images, tables and tabs from the reference are left out, and so are bold words and links inside a paragraph. A block is one plain string, which keeps every place a number.
- **People can't type in it.** It shows what agents write. An editor has its own cursors and needs a different contract.
- **Comments can be resolved, not answered.** `comments-panel` has threads.
- **A name in the middle of dense text still covers a word or two.** It keeps off other names and pointers, takes free space first, such as the end of a line, covers a suggestion last, and steps back while somebody looks at one. With many agents close together, suggestions can still be covered.
- **Everything is drawn.** There is no windowing: 400 paragraphs with 200 suggestions and 20 agents take about 35 ms per change.
- **The app moves pointers and comments when a suggestion is accepted**, with `placeAfter`. `applySuggestion` moves the other suggestions.
