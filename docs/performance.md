# Performance

A screen in this kit is often open all day, next to other work. So what a component does while nobody touches it matters as much as how fast it appears. `npm run perf` measures both, and what a pointer sweeping over it costs.

```bash
npm run perf -- agent-tree                    # one component
npm run perf -- --save before                 # everything, about five minutes, kept under a name
npm run perf -- agent-tree --against before   # after a change, next to what it was
```

The numbers are milliseconds of the browser's main thread, and they swing by ten to twenty percent from run to run. Close other programs, and compare only runs of the same computer.

## What turned out to cost time here

| Instead of | Do | Why |
| --- | --- | --- |
| `toLocaleString`, `new Intl.…` in a render or at the top of a file | `formatNumber`, `formatDate` and the others in the kernel | It makes a new formatter on every call. The first one of a page takes 8 ms |
| Animating `transform` on something inside an `<svg>` | Animate the whole `<svg>`, or an HTML element | Inside, every frame lays out the page anew |
| `offset-path`, `background-position`, `stroke-dashoffset`, `box-shadow`, `width` without an end | `transform` and `opacity`. A way along a curve can be `Keyframes`, as in `cache-flow.tsx` | Only those two run without the page. Everything else wakes it sixty times a second |
| An animation on each of many small parts | One moving part behind a `clip-path`, as in `AgentMark` | Each animated part is a layer that is sorted again in every frame |
| `contain: layout` or `overflow: hidden` on each of hundreds of items | Only on the box around them, or on the few that need it | Each one is a node of its own for the compositor |
| `backdrop-filter` or `filter: blur()` under something that scrolls | `LinearFade`, which is one gradient | A blur is worked out again for every frame |
| Reading a size, then writing, for one element after the other | Read all, then write all, as `useGlide` does | Each turn forces a layout |
| A bar whose `width` grows | `Fill` | It slides instead |
| `import { Icon } from` a barrel in a dev server | The plugin in `scripts/icons.mjs` | The icon package is 7 MB in one file |

One-time movements of a fifth of a second may use `height` or `width` where nothing else does the job, such as in `Fold` and `useMorph`.
