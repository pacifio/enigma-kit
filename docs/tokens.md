# Tokens

`tokens/tokens.json` is the only place where a value is written down. Each entry has a name, a light and a dark value and a sentence on what it is for. Read it before you invent a color.

```bash
npm run tokens              # writes the CSS files after an edit
npm run tokens -- --check   # fails if they are out of date (part of npm run check)
```

| File | For |
| --- | --- |
| `tokens/tokens.css` | Everything. Defines `--ds-*`, and feeds affectUI's `--aui-*` from them |
| `tokens/bridge-beautiful-ui.css` | Feeds Beautiful UI's names (`--ink`, `--surface`, `--accent` …). Loaded after its own stylesheet |
| `tokens/tailwind.css` | Optional `@theme` for Tailwind v4: `bg-ds-surface`, `text-ds-muted`, `rounded-ds-lg` |
| `tokens/tokens.dtcg.json` | The W3C design token format, for Figma and Style Dictionary |
| `tokens/affectui-original.css` | Optional. affectUI's own values where this kit raised the contrast |

Light is the default. `.dark` or `data-theme="dark"` on any element switches everything inside it, so a dark panel in a light page works. `.light` switches back.

## Which token

| You are drawing | Use |
| --- | --- |
| A title, a label, a value | `--ds-ink` |
| A second line, a hint, an icon at rest | `--ds-muted` |
| A placeholder in a field | `--ds-placeholder`. It is too light for anything a person has to read |
| What lies behind a whole raised page, and the page itself | `--ds-ground`, and `--ds-sheet` with `--ds-sheet-line` |
| A card, a field | `--ds-surface` with `--ds-shadow-card` |
| A menu, a popover, a dialog | `--ds-overlay` with `--ds-shadow-popover` |
| Hover | `--ds-subtle`. Pressed or selected: `--ds-subtle-strong` |
| A header or footer that content scrolls under | `--ds-subtle-solid`, because the others are see-through |
| A hairline | `--ds-border` at 0.5px or 1px |
| The one main button | `--ds-primary` and `--ds-on-primary` |
| Live progress, the current path | `--ds-accent`. As text: `--ds-accent-ink` |
| A status in words | `--ds-danger`, `--ds-warning`, `--ds-success`, `--ds-info` on their `-soft` backgrounds |
| A dot, bar, line or glyph | The palette: `--ds-red`, `--ds-orange`, `--ds-green`, `--ds-blue` … |
| An agent | `agentColor(index)`, or the agent's own `color` |
| A kind of step | `kindColor[span.kind]` |
| A connector | `--ds-wire`, and `--ds-wire-active` on the current path |

The palette is for marks, the status colors are for text. `--ds-orange` on white is 2.5:1: fine for a dot next to a word, unreadable as the word.

## The dark theme

The page is pure black, so that it is really off on an OLED screen. Nothing is told apart by a gray background alone:

| Layer | Value | What sets it apart |
| --- | --- | --- |
| `--ds-ground`, `--ds-page` | `#000000` | – |
| `--ds-sheet` | `#080808` | Its line, `--ds-sheet-line` |
| `--ds-surface` | `#0a0a0a` | A hairline in `--ds-shadow-card` |
| `--ds-overlay` | `#111111` | A brighter hairline and the only real shadow |

Shadows can't be seen on black. Something that floats needs `--ds-shadow-card` or `--ds-shadow-popover`, whose first part is that line. Bright areas glow here, so large ones stay a tint: `--ds-subtle`, never a gray of your own.

## Your brand

Usually three edits in `tokens.json` are enough:

1. `font`, if your product has its own typeface.
2. `primary` and `on-primary`, for the main button.
3. `accent`, `accent-ink`, `accent-soft` and `focus`, for what is live and focused. Keep it apart from your red, orange and green, which already mean something.

Then run `npm run tokens` and `npm run shots`, and look at the pictures in both themes.

Five values differ from affectUI's: muted, placeholder, success, warning and info. Theirs fall short of 4.5:1 in the light theme, so they are a little darker here. `tokens/affectui-original.css` brings them back.

If you change a text or status color, measure it: 4.5:1 for text against the surface it sits on, also on its own `-soft` background, and 3:1 for the focus ring. Current values:

| | On a light card | On its own tint |
| --- | --- | --- |
| muted | 4.94 | – |
| success | 5.37 | 4.86 |
| warning | 5.17 | 4.65 |
| info | 5.61 | 5.00 |
| muted, dark theme | 6.87 | – |

## Rules

- No hex values in components, and no opacity to make a color lighter. Mix two tokens: `color-mix(in srgb, var(--ds-red) 16%, var(--ds-surface))`.
- Never set a token from inside a component. Give it a variable of its own (`--row`) and use that.
- Names describe the job, not the look. If a job is missing, add a token for it with its sentence.
