---
name: ds-next
description: Builds the next component of this design system in the planned order. Use when the user says next, continue, go on, or asks what to build now.
---

# Build the next one

Next in the build order:

```!
node scripts/coverage.mjs --next 3 || true
```

Take the first. If the list is empty, everything is built: run `npm run coverage -- --strict` and tell the user.

If "Decisions" in `CLAUDE.md` limits the goal (one wave, one product), take the first that belongs to it.

Build it by following `.claude/skills/ds-build/SKILL.md` from start to finish, then say what comes after it.
