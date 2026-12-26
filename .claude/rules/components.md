---
paths:
  - "src/components/ui/**/*.tsx"
  - "src/blocks/**/*.tsx"
---

# Component files

- `*-clean.tsx` are third-party files. Use them, don't change them.
- First line `"use client";`, then imports, then a comment on what it is for and what was hard, then the props type with comments on units and defaults, the component, its helpers, and `const css` at the end.
- `<Style name="<slug>">{css}</Style>` once per component. One prefix (`.ds-xyz`), parts as `.ds-xyz__part`, states as attributes.
- What a person can change comes as `x`, `defaultX`, `onXChange` through `useControllable`.
- Time comes from `now` or `useNow`. Never `Date.now()`, `setInterval` or `setTimeout`.
- `@container` for narrow layouts, logical properties for sides, `tabular-nums` on numbers that change.
- Numbers go through the kernel's `format…` functions, statuses through `StatusGlyph` and `StatusTag`.
- If you break a rule on purpose, say why where you do it: `// check-ok: clock – the copied tick resets itself`. Only for real exceptions.
- After an edit: `npm run check -- <slug>`.
