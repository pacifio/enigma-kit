---
name: ds-build
description: Builds one component or block of this design system from its spec, with demo, tests and a visual check. Use when the user names an item to build, such as "build agent-ledger", or a slug from catalog.json that has no file yet.
argument-hint: "[slug]"
---

# Build $ARGUMENTS

Build exactly one item. If the name isn't a slug, find the closest one in `catalog.json` and say which you took. If it exists already, ask whether to improve it.

## 1. Understand it

Read, in this order:

1. Its spec in `specs/components/` or `specs/blocks/`.
2. The family guide the spec links to. Copy its skeleton as your starting point.
3. The reference file the spec names. Take from it what the data looks like, the edge cases and the keyboard. Not its wording, and not its code.
4. The nearest finished component of the same family, or the worked example the guide names.
5. The kernel functions and bundled components the spec lists. Open them. Don't guess a signature.

If the spec has "Needs these first" and one of them is missing, stop and offer to build that one.

Then tell the user in three or four sentences what you are going to build: the main idea, the data it takes, the part you expect to be hard. For an XL item, propose what the first version leaves out and wait for a yes.

## 2. Build it

- The pure part first (placing, grouping, state changes) with its tests, then the drawing.
- Then the states: empty, loading, one, too many, failed, long text.
- Then the keyboard and the announcements.
- Then the narrow layout.
- The demo shows the states that matter side by side and wires every callback.

Missing something that other components need too? Add it to the kernel with a test, and mention it at the end.

## 3. Check it

```bash
npm run check -- <slug>
npm run test -- <slug>
npm run shots -- <slug>
npm run shots -- <slug> --width 380
```

**Open all four pictures and look at them**: light, dark, and both at 380px. Compare them with pictures of two neighbors. Look for text that is cut off, uneven gaps, color where nothing is live or wrong, shadows that differ, lines that miss their card, and anything that looks unfinished. Fix it and take new ones. Expect to do this two or three times.

Then use it: start `npm run dev` if you can drive a browser, or write the interaction as a test. Go through the points under "Done when" one by one.

## 4. Finish

- Go through `docs/definition-of-done.md`.
- `npm run verify` has to pass.
- Tell the user what it does, which "Done when" points are covered by a test and which you tried by hand, and what is open. Name the pictures so they can look.
- Offer to commit it, with a message such as `Add agent-ledger`.
