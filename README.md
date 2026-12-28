<div align="center">

<img src="public/enigma.svg" width="72" height="72" alt="">

# Enigma Kit

**Interfaces for AI agents.**<br>
260 React components that show what your agents do, what it costs and when they need you.

[**See them all running →**](https://enigma.pacifio.dev)

[![npm](https://img.shields.io/npm/v/enigma-kit?color=14b8a6&label=npm)](https://www.npmjs.com/package/enigma-kit)
[![MIT](https://img.shields.io/badge/license-MIT-14b8a6)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-14b8a6)](https://react.dev)

<a href="public/media/enigma-kit.mp4"><img src="public/media/enigma-kit.webp" width="100%" alt="The wall of components, tilted, and then each family of agent components lifted out of it with its count"></a>

<sub>The full film: <a href="public/media/enigma-kit.mp4">35 seconds in 4K</a></sub>

</div>

Your agent plans, calls tools, spawns other agents, spends money and sometimes needs a yes from a person. Most apps show all of that as a chat bubble with a spinner.

These are the other screens.

```bash
npm install enigma-kit
```

```tsx
import "enigma-kit/tokens.css";
import { AgentTree } from "enigma-kit/agent-tree";

export default function Page() {
  return (
    <AgentTree
      run={{
        startedAt: Date.now() - 14_000,
        agents: [
          { id: "lead", name: "Lead" },
          { id: "coder", name: "Coder", parentId: "lead" },
        ],
        spans: [
          { id: "1", agentId: "lead", kind: "agent", name: "Fix the checkout bug", status: "running", start: 0, cost: 0.04 },
          { id: "2", agentId: "coder", kind: "agent", name: "Patch total.ts", status: "running", start: 9_000, cost: 0.11 },
        ],
      }}
    />
  );
}
```

<table>
<tr><td width="33%"><a href="https://enigma.pacifio.dev/component/agent-tree"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-agent-tree-dark.webp"><img alt="Agent Tree" src="public/previews/component-agent-tree-light.webp"></picture></a><br><sub><b>Agent Tree</b></sub></td><td width="33%"><a href="https://enigma.pacifio.dev/component/trace-waterfall"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-trace-waterfall-dark.webp"><img alt="Trace Waterfall" src="public/previews/component-trace-waterfall-light.webp"></picture></a><br><sub><b>Trace Waterfall</b></sub></td><td width="33%"><a href="https://enigma.pacifio.dev/component/approval-card"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-approval-card-dark.webp"><img alt="Approval Card" src="public/previews/component-approval-card-light.webp"></picture></a><br><sub><b>Approval Card</b></sub></td></tr>
<tr><td width="33%"><a href="https://enigma.pacifio.dev/component/context-window"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-context-window-dark.webp"><img alt="Context Window" src="public/previews/component-context-window-light.webp"></picture></a><br><sub><b>Context Window</b></sub></td><td width="33%"><a href="https://enigma.pacifio.dev/component/agent-metro-map"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-agent-metro-map-dark.webp"><img alt="Agent Metro Map" src="public/previews/component-agent-metro-map-light.webp"></picture></a><br><sub><b>Agent Metro Map</b></sub></td><td width="33%"><a href="https://enigma.pacifio.dev/component/cost-waterfall"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-cost-waterfall-dark.webp"><img alt="Cost Waterfall" src="public/previews/component-cost-waterfall-light.webp"></picture></a><br><sub><b>Cost Waterfall</b></sub></td></tr>
<tr><td width="33%"><a href="https://enigma.pacifio.dev/component/computer-use"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-computer-use-dark.webp"><img alt="Computer Use" src="public/previews/component-computer-use-light.webp"></picture></a><br><sub><b>Computer Use</b></sub></td><td width="33%"><a href="https://enigma.pacifio.dev/component/decision-tree"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/component-decision-tree-dark.webp"><img alt="Decision Tree" src="public/previews/component-decision-tree-light.webp"></picture></a><br><sub><b>Decision Tree</b></sub></td><td width="33%"><a href="https://enigma.pacifio.dev/block/mission-control"><picture><source media="(prefers-color-scheme: dark)" srcset="public/previews/block-mission-control-dark.webp"><img alt="Mission Control" src="public/previews/block-mission-control-light.webp"></picture></a><br><sub><b>Mission Control</b></sub></td></tr>
</table>

## 121 components made for agents

| | | For example |
| ---: | --- | --- |
| **28** | Graphs | Agent Tree, Agent Metro Map, Decision Tree, Memory Graph, Threat Model |
| **17** | Timelines | Trace Waterfall, Agent Flame Graph, Critical Path, Rewind Branches |
| **11** | Row lists | Agent Inbox, Agent Ledger, Tool Call Card, Away Summary |
| **9** | Cells and strips | Context Window, Context Compaction, Confidence Gate |
| **8** | Trails | Agent Checkpoints, Agent Plan, Agent Steering |
| **8** | Text that streams | Response Stream, Inline Diff, Source Map |
| **8** | Scenes | Computer Use, Voice Session, Self-Review Loop |
| **7** | Agent charts | Token Budget, Cost Waterfall, Latency Range |
| **5** | Boards | Agent Queue, Delegate Board, Scheduled Runs |
| **5** | Card decks | Approval Gates, Review Center, Agent Task Queue |
| **5** | Asking a person | Approval Card, Permission Request, Autonomy Dial |
| **4** | Flows | Token Flow, Guardrail Funnel, Model Router |
| **4** | Agent tables | Decision Table, Conflict Radar, Rerank List |
| **2** | Treemaps | Context Map, Repo Map |

And what goes around them: **80** for the rest of the app (inputs, charts, navigation, dialogs), **22** whole blocks, **10** for chat, and **27** extra from Beautiful UI.

## Why it holds together

- **One data model.** Give the same `run` to a tree, a waterfall and an inbox. They show the same status, the same times and the same cost.
- **Data in, events out.** No component fetches, stores or polls. Bring any agent framework, any backend.
- **No Tailwind, no CSS setup.** One stylesheet of tokens. Light and dark. Change a token and everything follows.
- **Two dependencies**, both for icons. React is the only peer.
- **Made to be used.** Keyboard, screen readers, reduced motion, phones, and the states nobody designs: empty, failed, far too many.
- **Tested.** More than 2,400 tests.

## Four ways to use it

**As a package.** `enigma-kit/<name>` for one component, `enigma-kit/kernel` for the layouts, clock and types underneath. Works with server components.

**As your own code.** The site is a [shadcn](https://ui.shadcn.com/) registry. Add it to your `components.json`:

```json
{ "registries": { "@enigma-kit": "https://enigma.pacifio.dev/r/{name}.json" } }
```

```bash
npx shadcn@latest add @enigma-kit/agent-tree
```

The component, what it is built on and the tokens land in your project. Edit whatever you like.

**As a workshop for Claude Code.** Clone it and open the folder. The specs, the design rules and the skills are in the repository:

```
/ds-use            picks components for a screen you describe
/ds-build toaster  builds one from its spec, with demo, tests and pictures
/ds-check          reviews what is there
```

**With any coding agent.** Each component on the site has a “Copy prompt” button, and every page a twin in Markdown. [llms.txt](https://enigma.pacifio.dev/llms.txt) lists them all.

The 27 extras are not in the npm package: they need Tailwind 4 and come from their maker. Each one's page on the site has its command.

## Credits

Enigma Kit stands on two MIT libraries. If you like what you see, go and star them too.

- **[affectUI](https://www.affectui.com/)** by Florian Höller. The clean look, 51 components, 2 blocks and the illustrations are his originals.
- **[Beautiful UI](https://www.beautifului.dev/)** by Shane Levine. The 27 components under "Extra".

Two effects are after [Skiper UI](https://skiper-ui.com) by [@gurvinder-singh02](https://gxuri.me), written anew here: the arrow of the tooltip and the Gooey Button.

affectUI also sells a Pro plan. 174 items here cover the same ideas as Pro items, but they are not his files: they were written for this kit, from its own specs and on its own kernel, with Claude Code. No Pro source is in this repository. If you want the originals, [buy them](https://www.affectui.com/). They use the same tokens and [install right into this kit](docs/use-in-your-app.md#official-affectui-pro-files).

This kit is not made or endorsed by either. [NOTICE.md](NOTICE.md) says what comes from where.

## Work on it

Node 22.22, 24.15, or 26 and newer.

```bash
npm install
npm run dev        # the gallery on http://localhost:3000
npm run verify     # types, tests, rules, coverage
npm run package    # the npm package, into package/
npm run video      # the film above, frame by frame
```

| Folder | |
| --- | --- |
| `src/kernel/` | Layouts for trees, graphs, lanes and treemaps, one clock, motion, status, formatting |
| `src/components/ui/`, `src/blocks/`, `src/beautiful/` | The components |
| `specs/`, `docs/` | One page per component, and the rules behind the look |
| `tokens/` | One JSON file, and the CSS made from it |
| `CLAUDE.md`, `.claude/` | The instructions, skills and agents |
| `reference/`, `vendor/` | The makers' own documentation and original files |

Browsers: Safari 17, Chrome 114, Firefox 125 and newer. [COVERAGE.md](COVERAGE.md) lists every item with its state.

## License

[MIT](LICENSE). Keep the files in `licenses/` with any code you take.
