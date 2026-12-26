# Beautiful UI in this kit

[Beautiful UI](https://www.beautifului.dev/) by Shane Levine is MIT-licensed: 27 components for agent interfaces, written for Tailwind v4.

**19 are bundled** in `src/beautiful/`, from a public mirror of the library. They are a little older than the website. **8 are newer than that mirror** (marked * below) and came from the official registry. One command gets the current version of all of them from the official registry:

```bash
npm run sync:beautiful                 # all 27
npm run sync:beautiful -- agent-ask    # one, with what it needs
npm run sync:beautiful -- --dry        # only look
```

They land in `src/beautiful/official/` and the gallery shows them instead of the bundled ones. Files you have changed are kept unless you add `--force`.

The eight newer ones (*) are already synced. Two things their registry leaves out were added here: `src/beautiful/official/lib/utils.ts`, which joins class names, and `public/agent-desktop.webp`, a placeholder drawn for this kit that Agent Screen shows until it gets a `streamSrc`. Their button needs `class-variance-authority` (Apache-2.0), a development dependency.

The current `sidebar-nav` uses the icon package `@central-icons-react/round-outlined-radius-2-stroke-2`, which has its own license and is not MIT. The script leaves that component out until you have decided and installed it. The bundled version draws its own icons and keeps working.

## How they fit in

- `src/beautiful/beautiful.css` loads their stylesheet, then `tokens/bridge-beautiful-ui.css`, which feeds their variables from this kit's tokens. Their layout and motion stay; colors, shadows and font come from here.
- `src/beautiful/restored.css` puts back rules the mirror had lost. `src/beautiful/contrast.css` is one change of ours: their light tags measure 2.2:1 to 3.6:1, now they are above 5:1.
- They are demos first: most have their content and timers built in. Before you use one in a product, replace both with props and callbacks. "When you use it" in each spec lists what to check.
- They need Tailwind v4. Without it, rebuild the part you need in the kit's own style.

## What to do with each

### Choose one (5)

Both libraries have it. Using both would show the same thing in two ways.

| Component | In affectUI | What to do |
| --- | --- | --- |
| [Loading State](../specs/beautiful-ui/loading-state.md) | [thinking-loader](../specs/components/thinking-loader.md) | Keep thinking-loader as the default and add an optional elapsed time to it. Use this file only if you prefer the pixel grid everywhere. |
| [Recommendation Card](../specs/beautiful-ui/recommendation-card.md) | [smart-recommendation](../specs/components/smart-recommendation.md) | affectUI's smart-recommendation is free, has undo and is already here. Use that and take the chips. |
| [Search](../specs/beautiful-ui/search.md) | [command-menu](../specs/components/command-menu.md) | Build command-menu and use this only for a small inline search. |
| [Code Block](../specs/beautiful-ui/code-block.md) | [code-block](../specs/components/code-block.md) | affectUI's code-block is free, highlights and wraps. Use it and add the diff view. |
| [Agent Avatar](../specs/beautiful-ui/agent-avatar.md) * | [avatar](../specs/components/avatar.md) | Choose one identity for agents. This kit uses the pixel mark because it stays clear at 16px. Use marbles only for large profile pages. |

### A head start for a spec (9)

affectUI's version is a spec here, and this is MIT code for much of it. Start from this file, then bring it in line with the spec.

| Component | In affectUI | What to do |
| --- | --- | --- |
| [Thinking](../specs/beautiful-ui/thinking-state.md) | [thinking-state](../specs/components/thinking-state.md) | Use it as the starting point for affectUI's thinking-state spec; replace the demo timers with real events. |
| [Streaming Text](../specs/beautiful-ui/streaming-text.md) | [ai-answer](../specs/components/ai-answer.md) | Combine with ai-answer: its structure, this tail. Feed it from useWordStream instead of a demo script. |
| [Approval Card](../specs/beautiful-ui/approval-card.md) | [decision-card](../specs/components/decision-card.md) | This is what affectUI calls decision-card, not an approval. Name it decision-card in your code to avoid two meanings of "approval". |
| [Task Rows](../specs/beautiful-ui/task-rows.md) | [agent-inbox](../specs/components/agent-inbox.md) | Use the list form as the row of agent-inbox and running-now. |
| [Task Plan](../specs/beautiful-ui/task-rows-plan.md) * | [agent-plan](../specs/components/agent-plan.md) | Take that pair of texts into agent-plan's data and keep one component. |
| [Prompt Bar](../specs/beautiful-ui/prompt-bar.md) | [chat-composer](../specs/components/chat-composer.md) | Use it as the starting point for chat-composer and add what the spec asks for: IME, drafts, attachments, states. It needs the glimm package. |
| [Records Table](../specs/beautiful-ui/records-table.md) | [data-table](../specs/components/data-table.md) | Use it as the starting point for data-table and add editing, ranges and undo. Its styles live in the .records-* rules of the stylesheet. |
| [Sidebar Nav](../specs/beautiful-ui/sidebar-nav.md) | [research-sidebar](../specs/blocks/research-sidebar.md) | Use it as the starting point for SidebarFrame, which all five sidebar blocks share. |
| [Flowchart](../specs/beautiful-ui/flowchart.md) * | [flow-builder](../specs/components/flow-builder.md) | Use its condition row inside flow-builder. |

### Part of something else (2)

Its idea belongs into a component that exists or will.

| Component | In affectUI | What to do |
| --- | --- | --- |
| [Expired Approval](../specs/beautiful-ui/approval-expired.md) * | [approval-card](../specs/components/approval-card.md) | Fold these five states into approval-card. The worked example in this kit already has them. |
| [Agent Screen](../specs/beautiful-ui/agent-screen.md) * | [computer-use](../specs/components/computer-use.md) | Fold open, teach and record into computer-use. |

### Keep as it is (10)

affectUI has nothing like it, or it does another job.

| Component | In affectUI | What to do |
| --- | --- | --- |
| [Agent Ask](../specs/beautiful-ui/agent-ask.md) * | [permission-request](../specs/components/permission-request.md) | Keep it next to permission-request. That one is about a right for the current step, this one about setup that pays off later. |
| [Tool Chips](../specs/beautiful-ui/tool-chips.md) | [tool-call-card](../specs/components/tool-call-card.md) | Use tool-call-card for details and this as its compact form for long threads. Feed both from the same Span. |
| [Context Cards](../specs/beautiful-ui/context-cards.md) | [rerank-list](../specs/components/rerank-list.md) | Keep it for "what did it read", and rerank-list for "why these ones". |
| [Diff Table](../specs/beautiful-ui/diff-table.md) | [conflict-radar](../specs/components/conflict-radar.md) | Keep. affectUI has nothing for tabular edits; inline-diff is for prose. |
| [Filter Table](../specs/beautiful-ui/filter-table.md) | [filter-menu](../specs/components/filter-menu.md) | Keep for tables with one obvious filter; filter-menu for several. |
| [Insight Cards](../specs/beautiful-ui/insight-cards.md) | [kpi-chart](../specs/components/kpi-chart.md) | Keep as the "insight" pattern; draw its charts with trend-chart when that exists. It needs the liveline package. |
| [Fine-tune Card](../specs/beautiful-ui/fine-tune-card.md) | – | Keep; affectUI has no counterpart. |
| [Selection Actions](../specs/beautiful-ui/selection-actions.md) | [inline-diff](../specs/components/inline-diff.md) | Keep as the way in and show the result with inline-diff. It needs the iconoir-react package. |
| [Credential Setup](../specs/beautiful-ui/credential-setup.md) * | [integration-settings](../specs/components/integration-settings.md) | Keep, and use the same recognition in integration-settings. Handle the values as secrets: no logs, no local storage. |
| [Automation Sentence](../specs/beautiful-ui/automation-sentence.md) * | [flow-builder](../specs/components/flow-builder.md) | Keep as the quick way to create an automation; flow-builder is for editing longer ones. |

### Read, don't use (1)

A good example of putting parts together.

| Component | In affectUI | What to do |
| --- | --- | --- |
| [Chat](../specs/beautiful-ui/chat-composer.md) | [collaboration-stream](../specs/components/collaboration-stream.md) | Read it as an example. Build your chat from response-stream, thinking-state and chat-composer. |

## The ideas worth taking

- **Loading State**: The elapsed time. After about three seconds a counter reassures more than another verb does.
- **Thinking**: One header for four kinds of content, so the thread keeps one rhythm whatever the model did.
- **Streaming Text**: The blurred tail on the last few characters, which makes uneven streaming look smooth.
- **Approval Card**: Several small questions in one card that keeps its size, instead of three cards in a row.
- **Expired Approval**: Expiry is a designed state with its own words, not a disabled button.
- **Agent Ask**: Proof first. "38 links in #design this month" persuades better than a permission name.
- **Tool Chips**: File chips with line counts at the end of a turn, which is what people check first in a coding agent.
- **Task Rows**: The number inside the ring while it runs (2 of 3), so progress needs no extra bar.
- **Task Plan**: The same card from draft to done. Every step has two texts, one before ("Send order") and one while it happens ("Sending order").
- **Chat**: Step names with their time as the reply's subheadings.
- **Prompt Bar**: @ and / open the same menu in the same place, with a hint line at its foot.
- **Recommendation Card**: Named things in the sentence are chips, so the one value that matters stands out.
- **Context Cards**: Length and source on every passage, which makes retrieval inspectable.
- **Diff Table**: Opt-out per row. People accept bulk edits when they can exclude the odd one.
- **Records Table**: The calculation row at the foot, one per column.
- **Filter Table**: Counts on the filters, always for the current data.
- **Sidebar Nav**: Every icon sits on the same vertical line open and closed, so collapsing moves nothing sideways.
- **Search**: The empty state offers something to do.
- **Flowchart**: Conditions as readable sentences instead of forms.
- **Insight Cards**: The sentence comes first and the chart is its evidence.
- **Code Block**: Code and diff in one frame.
- **Fine-tune Card**: Show agent edits in the same controls a person would use.
- **Selection Actions**: The free-text field comes first in the bar.
- **Agent Screen**: "teach a task" by doing it once while it records.
- **Agent Avatar**: An orange dot when it waits for you, on the avatar itself.
- **Credential Setup**: Recognize a pasted secret by its prefix and put it where it belongs, and say so.
- **Automation Sentence**: Natural language on the outside, structured data underneath.
