# Using it in your app

The kit is a workshop and a library: you build and look at components here, then bring what you need into your app. As a package, with one command, or by hand.

## From npm

```bash
npm install enigma-kit
```

Import `enigma-kit/tokens.css` once, then `enigma-kit/agent-tree` and so on: the name is the one in the gallery's address. `enigma-kit/kernel` has the types and layouts. `enigma-kit` alone exports everything, except for a few helpers whose name two files share; those are only under their component's own path. Beautiful UI's components are not in the package.

`npm run package` writes the package into `package/`, and `npm publish ./package` puts it on npm. The kit's own `package.json` is private on purpose.

## With the shadcn CLI

The kit is a shadcn registry of its own. `npm run dev` serves it, and `npm run build` writes it into `out/r/`, so any static host will do.

1. Your app needs a `components.json` (`npx shadcn@latest init` writes one). Add the registry to it, with the address your gallery runs at:

```json
{ "registries": { "@enigma-kit": "https://enigma.pacifio.dev/r/{name}.json" } }
```

For a kit you have changed, use the address of your own gallery, such as `http://localhost:3000/r/{name}.json`.

2. Add what you need:

```bash
npx shadcn@latest add @enigma-kit/agent-tree
```

What it is built on comes along: the tokens (merged into your stylesheet), the kernel, other components, packages and the license texts. `@enigma-kit/agent-tree-demo` brings the demo with its sample data.

The tokens don't touch your page itself. For the black background, give it to `body`: `background: var(--ds-page); color: var(--ds-ink); font: 400 13px/20px var(--ds-font)`.

For a coding agent, each component has a “Copy prompt” button. Its page as Markdown is at `/md/component/agent-tree.md`, and `/llms.txt` lists them all.

Every page of the gallery has the command, a React example, the same thing as plain HTML and CSS, and a table of props. The HTML is a still: it looks right in both themes, but nothing in it reacts. Take it for a mock-up, an email or another framework, and React for the real thing.

Beautiful UI's components come from their maker's registry; their pages show that command. They need Tailwind 4.

Before you put `out/` on a public address: the files that came from affectUI and Beautiful UI are MIT, and their notices travel with each item. Official affectUI Pro files that you installed with a license are yours to use but not to hand on, so the registry leaves them out. The gallery itself shows whatever is in the folders: keep them out of a copy you publish.

## By hand

| From | To | Notes |
| --- | --- | --- |
| `tokens/tokens.css` | Your global stylesheet, imported first | Defines all variables for light and dark |
| `src/kernel/` | The same folder, reachable as `@/kernel` | Leave out the test files if you like |
| `src/components/ui/<slug>.tsx` | Your components folder, reachable as `@/components/ui` | Take the files it imports too. They are listed under "Compose from" in its spec |
| `licenses/` | Next to the code | MIT asks for the notice to stay with it |

Then:

```bash
npm install @hugeicons/react @hugeicons/core-free-icons
```

The kernel imports `badge-clean`, so that one always comes along.

## What your app needs

- **React 19.** `<Style>` relies on React moving `<style href precedence>` into the head. On React 18 every component would print its styles in place.
- **TypeScript with `@/*`** pointing at your source folder. If your alias is different, replace it in the copied files.
- **No Tailwind**, except for the Beautiful UI components, which need version 4. With Tailwind in your app, `tokens/tailwind.css` gives you classes for the same tokens.
- **Single icons, optional**: `scripts/icons.mjs` loads icons one by one, as a Vite plugin or, through `scripts/icons-loader.mjs`, as a Turbopack loader (see `next.config.ts`). Without it the dev server sends the whole icon package, 7 MB, to the browser. Builds leave out what isn't used either way.
- **Next.js**: files that use hooks start with `"use client"` already. Load the font with `next/font` and put its variable into `--ds-font`.

## Dark mode

Put `class="dark"` or `data-theme="dark"` on `<html>`, or on any part of the page. To follow the system without a switch:

```html
<script>
  document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches);
</script>
```

Run it before the page is drawn, or it flashes white.

## Browsers

| Needs | Chrome, Edge | Safari | Firefox |
| --- | --- | --- | --- |
| Container queries | 105 | 16 | 110 |
| `color-mix()` | 111 | 16.2 | 113 |
| `popover` | 114 | 17 | 125 |
| `inert` | 102 | 15.5 | 112 |

So Safari 17, Chrome 114 and Firefox 125 or newer. In browsers that can't animate an SVG path from CSS, wires jump to their new place instead of gliding.

## Official affectUI Pro files

With an affectUI license you can install the original of any Pro component instead of building it:

1. Create the key at https://www.affectui.com/account/downloads and put it into your environment as `AFFECTUI_TOKEN`. It never goes into a file that is committed, or into a chat.
2. `components.json` in this kit already has the registry entry. Run:

```bash
npx shadcn@latest add @affectui/agent-ledger-clean
```

The file lands as `src/components/ui/agent-ledger-clean.tsx`. The gallery and `npm run coverage` count it as built, and it reads this kit's tokens. The demo is yours to write; `reference/affectui/references/items/agent-ledger-clean.md` has its props.

You can mix: official files for the hard ones, your own for the rest. They look alike because they share the tokens.
