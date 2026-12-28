# Notices

This kit contains third-party code under the MIT license. Keep the license texts in `licenses/` with any code you copy from here.

| What | Where | Copyright | License text |
| --- | --- | --- | --- |
| affectUI: 51 components, 2 blocks, 18 illustrations, 4 motion pieces | `src/components/ui/*-clean.tsx`, `src/blocks/*-clean.tsx`, `src/illustrations/`, `src/motion/`, `vendor/affectui-classic/` | © 2026 Florian Höller (adfects) | `licenses/affectui-MIT.txt` |
| affectUI's documentation for all items | `reference/affectui/` | © 2026 Florian Höller (adfects) | `licenses/affectui-MIT.txt` |
| One function in the kernel: `markCells`, the pattern of the agent mark | `src/kernel/ui.tsx` | © 2026 Florian Höller (adfects) | `licenses/affectui-MIT.txt` |
| Beautiful UI: 19 components, two helpers and a stylesheet | `src/beautiful/`, `vendor/beautiful-ui/` | © 2026 Shane Levine. Taken from a public mirror, © 2026 Turbo | `licenses/beautiful-ui-MIT.txt`, `licenses/beautiful-ui-mirror-MIT.txt` |

Some illustrations and Beautiful UI components show logos of other companies (Slack, Notion, Gmail and others). MIT covers the code that draws them, not those trademarks. Swap them for the services your product really connects to.

Two of these files were changed: `src/beautiful/selection-actions.tsx` imports its helpers from this kit's folder, and `src/components/ui/tooltip-clean.tsx` has an `arrow` (since 1.0.1).

Two effects are after Skiper UI (https://skiper-ui.com) by @gurvinder-singh02, whose free version asks for attribution: the arrow of that tooltip, after Skiper 102, and `src/components/ui/gooey-button.tsx`, after Skiper 46, which is itself inspired by nextjs.org. Both were written anew for this kit, without Radix, Tailwind or Framer Motion.

Sources, both read on 2026-12-26: https://github.com/flohoeller/affectui and https://www.beautifului.dev/

**affectUI Pro is not included.** The descriptions in `specs/` were written for this kit. They use the one-line summaries from affectUI's MIT-licensed catalog and link to its MIT-licensed reference. "affectUI" and "Beautiful UI" are the names of their makers' products; this kit is not made or endorsed by either.

Everything else here (tokens, kernel, the eight example components, specs, guides, scripts, gallery) was written for this kit and is under the MIT license in `LICENSE`.
