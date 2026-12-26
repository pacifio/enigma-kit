---
paths:
  - "src/kernel/**/*"
---

# Kernel files

Everything is built on this folder, so a change here reaches every component.

- Add, don't change. A new optional argument is fine, a new meaning for an old one isn't.
- Layouts, formatters and selectors are pure functions: no DOM, no clock, no randomness.
- Every function has a comment that says what it is for and what it does in the odd case (empty list, zero length, a loop in the data), and a test for that case.
- Only put something here when a second component needs it.
- Export it from `src/kernel/index.ts`, and add it to the table in `docs/component-recipe.md`.
- Afterwards run `npm run verify` and `npm run shots`, not just the tests of one component.
