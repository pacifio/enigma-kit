# Enigma Kit

A design system for interfaces to AI agents, put together from [affectUI](https://www.affectui.com/) and [Beautiful UI](https://www.beautifului.dev/), and built out with Claude Code.

| | On the site | Specs in here | Working code in here |
| --- | --- | --- | --- |
| affectUI components | 205 | 205 | 205 |
| affectUI blocks | 22 | 22 | 22 |
| Beautiful UI components | 27 | 27 | 27 |

affectUI gives away 51 components and 2 blocks; those are the originals. The other 174 are a paid product, and their source isn't in this kit: the versions here were built from this kit's own specs, on its shared layer. Five more, for the app around them, exist only here. [COVERAGE.md](COVERAGE.md) lists every item with its state.

## Start

You need Node 22.22, 24.15, or 26 and newer.

```bash
npm install
npm run dev        # the gallery: every component with its preview, install command, React, HTML and props
```

The gallery is also a [shadcn](https://ui.shadcn.com/) registry. While it runs, your app can take a component with everything it needs:

```bash
npx shadcn@latest add @enigma-kit/agent-tree
```

[docs/use-in-your-app.md](docs/use-in-your-app.md) says how to set that up.

Then open the folder in Claude Code:

```
/ds-setup          installs, checks, and asks the few things only you can decide
/ds-next           builds the next component
/ds-build toaster  builds the one you name
/ds-wave 1         works through what is left of wave 1, several at a time
/ds-check          reviews what is there
/ds-use            picks components for a screen in your app
```

Start with `/ds-build agent-ledger` and look at the result before you let it run through a whole wave. What you correct in the first ones, the rest will follow.

## Two ways to the paid components

**Build your own.** That is what the kit is made for. The results follow the same ideas and the same tokens, but they are your components, not copies. You should know that affectUI's maker asks coding agents not to rebuild his items. His license terms don't forbid designing your own, and they do forbid getting the paid source without a license, so the kit does the first and not the second.

**Buy the originals.** affectUI sells a plan with all components, and the files install right into this kit: put your key into the environment as `AFFECTUI_TOKEN` and run `npx shadcn@latest add @affectui/agent-ledger-clean`. They use the same tokens, so you can mix both. Details are in [docs/use-in-your-app.md](docs/use-in-your-app.md).

166 components are a lot to build and to review, even with Claude Code. If you want all of them soon, look at the license first.

## What is in here

| Folder | |
| --- | --- |
| `CLAUDE.md`, `.claude/` | The instructions: rules, six skills, two subagents |
| `specs/` | One page per component: the idea, the states, what "done" means |
| `docs/` | Design language, tokens, motion, accessibility, wording, data model, build plan, and 16 guides with code, one per family |
| `src/kernel/` | The shared layer: layouts for trees, graphs, lanes and treemaps, one clock, gliding, status, formatting, safe text from models. Tested |
| `src/components/ui/`, `src/blocks/`, `src/beautiful/` | The components |
| `src/gallery/` | The gallery and its demos |
| `tokens/` | One JSON file, and the CSS made from it |
| `reference/`, `vendor/` | The makers' own documentation and original files |

## Good to know

- **The look** is affectUI's clean style. Beautiful UI's components keep their layout and take over the same colors. Five of its colors are a little stronger here because the originals are hard to read; `docs/tokens.md` says which, and one import brings them back.
- **Beautiful UI's bundled files are older** than its website. `npm run sync:beautiful` gets the current ones from the official registry.
- **It needs React 19**, and Safari 17, Chrome 114 or Firefox 125.
- **It is measured.** `npm run perf` shows how much work each component makes, and [docs/performance.md](docs/performance.md) what to avoid.
- **The pictures** (`npm run shots`) and the measurements need an installed Chrome.

## Licenses

affectUI's free items and Beautiful UI are MIT. Keep the files in `licenses/` with the code. [NOTICE.md](NOTICE.md) says what comes from where.
