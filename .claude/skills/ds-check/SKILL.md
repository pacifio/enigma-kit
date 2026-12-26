---
name: ds-check
description: Reviews components of this design system against its rules, states, accessibility and look, with pictures. Use when the user asks to check, review or polish a component, or after editing tokens or the kernel.
argument-hint: "[slug, or nothing for everything]"
---

# Check $ARGUMENTS

**One component:** run `npm run check -- <slug>`, its tests, and both `shots` (full width and `--width 380`). Open the pictures. Read the file. Go through every line of `docs/definition-of-done.md` and every point under "Done when" in the spec. Try to break it: no items, two hundred items, a 90-character name, a rejected promise, two fast clicks, the keyboard alone.

**Everything:** run `npm run verify`, then `npm run shots`, and look at all pictures of components built here, side by side. Look for the one that doesn't belong: another gap, another shadow, another gray.

**After a token or kernel change:** compare with pictures from before it. `git stash` or a second worktree gives you those.

Report what you found, worst first. For each: where, what happens, what a person would notice, and the fix. Say what you checked and found in order, in one line. If nothing is wrong, say that and stop; don't invent findings.

Fix things only if the user asked for it. Then check again.
