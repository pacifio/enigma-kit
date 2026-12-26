---
name: ds-setup
description: Sets up this design system kit after unzipping or cloning. Installs it, proves that it works, and settles the few choices only the user can make (official Pro files or own versions, brand, target app). Use when the user says set up, install, get started, or when node_modules is missing.
---

# Set up the kit

1. **Install and prove it.** Run `npm install`, then `npm run verify`. If something fails, fix the cause before going on and tell the user what it was.
2. **Version control.** If this folder isn't a git repository, offer to run `git init` and make a first commit. Every component becomes its own commit later, so a bad one is easy to undo.
3. **Pictures.** Run `npm run shots -- approval-card`. It needs an installed Chrome, or `CHROME_PATH` pointing at a Chromium. If neither exists, say so: without pictures nobody checks how things look.
4. **Ask these three things**, together, with a suggestion for each:
   - *Pro components:* does the user have an affectUI license? With one, the originals can be installed (`docs/use-in-your-app.md`). Without one, you build their own versions from the specs. Mention that the vendor would rather people don't rebuild its items, and that the license can still be bought later. Don't ask for the key itself.
   - *Brand:* keep the neutral look, or set font, main button and accent now? `docs/tokens.md` says which tokens.
   - *Goal:* the whole system, wave 1, or the components for one product? In which app will they be used?
5. **Beautiful UI.** Offer `npm run sync:beautiful`. It fetches the current version of all 27 components from the library's own registry, including 8 that aren't bundled. Afterwards run `npm run verify`. If a synced file has type errors, fix the types in that file and leave `tsconfig.json` alone.
6. **Write the answers down** in `CLAUDE.md` under a new heading "Decisions", in a few lines, so the next session knows them.
7. **Finish** with what works, what was decided, and the next command: `/ds-next`.
