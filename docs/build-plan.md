# Build plan

174 items were not free to copy, so they are specs here. 8 of them (✓) are already built as worked examples, which leaves 166. This is the order.

It follows three rules: what other things are made of comes first, items of one family come together, and small ones come before large ones. `npm run coverage -- --next` always knows the next one, and `/ds-next` builds it.

## How to work through it

- **You don't need all of it.** Wave 1 covers most products. Pick from the rest by need; every spec says what it is for, and its "Needs these first" names what it is made of.
- **Do a family in one go.** The second timeline can use what the first one settled.
- **Review the first item of each family yourself.** It sets the pattern for the others. From the second one on, `/ds-wave` can work through a list.
- **At most three at once**, in different families, so they don't edit the same files. The kernel is shared: a change there is its own commit, made before the components that need it.
- **Commit after each component.** One that went wrong is then easy to throw away.

## Sizes

| | Lines, roughly | What makes it that size |
| --- | --- | --- |
| S | up to 120 | One idea, few states |
| M | 120 to 200 | Several states, one interaction |
| L | 200 to 350 | Layout or live data plus keyboard |
| XL | 350 and more | An editor or a workspace. Agree on a first version before you start |

## Wave 1: The daily set (33)

What nearly every agent product needs: a trace, approvals, an inbox, plans and trails, answers, basic charts and pickers. After this wave you can ship.

Sizes: 4 S, 15 M, 13 L, 1 XL

| Family | In this order |
| --- | --- |
| [Row lists](engines/rows.md) | [agent-inbox](../specs/components/agent-inbox.md) ✓, [away-summary](../specs/components/away-summary.md), [running-now](../specs/components/running-now.md), [agent-ledger](../specs/components/agent-ledger.md), [agent-monitor](../specs/components/agent-monitor.md), [memory-panel](../specs/components/memory-panel.md) |
| [Rails and trails](engines/rail.md) | [agent-checkpoints](../specs/components/agent-checkpoints.md) ✓, [agent-task-card](../specs/components/agent-task-card.md), [agent-trail](../specs/components/agent-trail.md), [thinking-state](../specs/components/thinking-state.md), [agent-plan](../specs/components/agent-plan.md), [agent-steering](../specs/components/agent-steering.md) |
| [Time axes](engines/timeline.md) | [trace-waterfall](../specs/components/trace-waterfall.md) ✓ |
| [Cell fields and strips](engines/cells.md) | [context-window](../specs/components/context-window.md) ✓ |
| [Asking a person](engines/ask.md) | [approval-card](../specs/components/approval-card.md) ✓, [handoff-request](../specs/components/handoff-request.md), [autonomy-dial](../specs/components/autonomy-dial.md), [decision-card](../specs/components/decision-card.md), [permission-request](../specs/components/permission-request.md) |
| [Text that streams or changes](engines/stream.md) | [response-stream](../specs/components/response-stream.md) ✓, [ai-answer](../specs/components/ai-answer.md), [inline-diff](../specs/components/inline-diff.md), [run-controls](../specs/components/run-controls.md) |
| [Charts](engines/chart.md) | [trend-chart](../specs/components/trend-chart.md) ✓, [stat-card](../specs/components/stat-card.md), [compact-breakdown](../specs/components/compact-breakdown.md), [kpi-chart](../specs/components/kpi-chart.md), [usage-meter](../specs/components/usage-meter.md) |
| [Card decks](engines/deck.md) | [toaster](../specs/components/toaster.md) |
| [Inputs and forms](engines/form.md) | [combobox](../specs/components/combobox.md), [command-menu](../specs/components/command-menu.md), [model-picker](../specs/components/model-picker.md), [chat-composer](../specs/components/chat-composer.md) |

## Wave 2: Depth (36)

Trees, lanes, logs, budgets and the table. It builds on patterns that wave 1 has settled.

Sizes: 2 S, 13 M, 19 L, 2 XL

| Family | In this order |
| --- | --- |
| [Cards and wires](engines/graph.md) | [agent-tree](../specs/components/agent-tree.md) ✓, [fallback-chain](../specs/components/fallback-chain.md), [agent-crew](../specs/components/agent-crew.md), [agent-fleet](../specs/components/agent-fleet.md), [deep-research-progress](../specs/components/deep-research-progress.md) |
| [Row lists](engines/rows.md) | [agent-findings](../specs/components/agent-findings.md), [multi-agent-run](../specs/components/multi-agent-run.md), [parallel-attempts](../specs/components/parallel-attempts.md), [agent-recap](../specs/components/agent-recap.md) |
| [Rails and trails](engines/rail.md) | [prompt-history](../specs/components/prompt-history.md), [agent-activity-log](../specs/components/agent-activity-log.md) |
| [Time axes](engines/timeline.md) | [blocked-on-you](../specs/components/blocked-on-you.md), [agent-lanes](../specs/components/agent-lanes.md) |
| [Cell fields and strips](engines/cells.md) | [agent-time-split](../specs/components/agent-time-split.md), [agent-health-card](../specs/components/agent-health-card.md), [context-compaction](../specs/components/context-compaction.md), [reasoning-summary](../specs/components/reasoning-summary.md), [fan-out-grid](../specs/components/fan-out-grid.md) |
| [Card decks](engines/deck.md) | [approval-gates](../specs/components/approval-gates.md), [review-center](../specs/components/review-center.md) |
| [Text that streams or changes](engines/stream.md) | [cited-answer](../specs/components/cited-answer.md), [collaboration-stream](../specs/components/collaboration-stream.md), [mail-compose](../specs/components/mail-compose.md) |
| [Charts](engines/chart.md) | [token-budget](../specs/components/token-budget.md), [agent-incident-card](../specs/components/agent-incident-card.md), [latency-range](../specs/components/latency-range.md), [breakdown-chart](../specs/components/breakdown-chart.md), [cost-waterfall](../specs/components/cost-waterfall.md) |
| [Tables and grids](engines/table.md) | [tool-calls-network](../specs/components/tool-calls-network.md), [data-table](../specs/components/data-table.md) |
| [Inputs and forms](engines/form.md) | [date-range-picker](../specs/components/date-range-picker.md), [dropzone](../specs/components/dropzone.md), [stepper-form](../specs/components/stepper-form.md) |
| [One-off scenes](engines/stage.md) | [agent-group](../specs/components/agent-group.md), [agent-island](../specs/components/agent-island.md), [computer-use](../specs/components/computer-use.md) |

## Wave 3: Specialists (47)

Diagrams and boards for one question each: who hands what to whom, what is blocked, what collided.

Sizes: 1 S, 16 M, 28 L, 2 XL

| Family | In this order |
| --- | --- |
| [Row lists](engines/rows.md) | [setup-guide](../specs/components/setup-guide.md), [comments-panel](../specs/components/comments-panel.md) |
| [Rails and trails](engines/rail.md) | [commit-trail](../specs/components/commit-trail.md) |
| [Time axes](engines/timeline.md) | [plan-vs-actual](../specs/components/plan-vs-actual.md), [run-window](../specs/components/run-window.md), [agent-branches](../specs/components/agent-branches.md), [agent-flame-graph](../specs/components/agent-flame-graph.md), [agent-swimlane-card](../specs/components/agent-swimlane-card.md), [handoff-swimlanes](../specs/components/handoff-swimlanes.md), [workflow-run-timeline](../specs/components/workflow-run-timeline.md), [agent-sequence](../specs/components/agent-sequence.md) |
| [Cards and wires](engines/graph.md) | [agent-workbench](../specs/components/agent-workbench.md), [feedback-memory](../specs/components/feedback-memory.md), [agent-board](../specs/components/agent-board.md), [agent-graph](../specs/components/agent-graph.md), [agent-loop](../specs/components/agent-loop.md), [agent-router](../specs/components/agent-router.md), [agent-state-machine](../specs/components/agent-state-machine.md), [decision-tree](../specs/components/decision-tree.md), [root-cause-tree](../specs/components/root-cause-tree.md), [tool-access-map](../specs/components/tool-access-map.md) |
| [Bands](engines/flow.md) | [guardrail-funnel](../specs/components/guardrail-funnel.md) |
| [Cell fields and strips](engines/cells.md) | [tool-activity](../specs/components/tool-activity.md), [confidence-gate](../specs/components/confidence-gate.md) |
| [Treemaps](engines/treemap.md) | [context-map](../specs/components/context-map.md) |
| [Card decks](engines/deck.md) | [agent-issue-stack](../specs/components/agent-issue-stack.md), [agent-task-queue](../specs/components/agent-task-queue.md), [agent-observability-stack](../specs/components/agent-observability-stack.md) |
| [Boards and moving cards](engines/board.md) | [agent-handoff](../specs/components/agent-handoff.md), [agent-queue](../specs/components/agent-queue.md), [delegate-board](../specs/components/delegate-board.md) |
| [Text that streams or changes](engines/stream.md) | [extraction-review](../specs/components/extraction-review.md), [source-map](../specs/components/source-map.md), [writing-assistant](../specs/components/writing-assistant.md) |
| [Charts](engines/chart.md) | [diff-timeline](../specs/components/diff-timeline.md), [experiment-card](../specs/components/experiment-card.md), [metering-chart](../specs/components/metering-chart.md), [token-forecast](../specs/components/token-forecast.md) |
| [Tables and grids](engines/table.md) | [decision-table](../specs/components/decision-table.md), [rerank-list](../specs/components/rerank-list.md), [conflict-radar](../specs/components/conflict-radar.md), [calendar](../specs/components/calendar.md) |
| [Inputs and forms](engines/form.md) | [integration-settings](../specs/components/integration-settings.md), [prompt-library](../specs/components/prompt-library.md) |
| [One-off scenes](engines/stage.md) | [run-transit](../specs/components/run-transit.md), [project-card](../specs/components/project-card.md), [voice-session](../specs/components/voice-session.md) |

## Wave 4: Rare and hard (38)

Things a few products need and that take the most care: metro maps, Petri nets, planners.

Sizes: 9 M, 20 L, 9 XL

| Family | In this order |
| --- | --- |
| [Row lists](engines/rows.md) | [model-pull](../specs/components/model-pull.md) |
| [Time axes](engines/timeline.md) | [inference-trace](../specs/components/inference-trace.md), [agent-roadmap](../specs/components/agent-roadmap.md), [agent-timing](../specs/components/agent-timing.md), [rewind-branches](../specs/components/rewind-branches.md), [taint-flow](../specs/components/taint-flow.md), [critical-path](../specs/components/critical-path.md), [rate-limit-planner](../specs/components/rate-limit-planner.md) |
| [Cards and wires](engines/graph.md) | [agent-consensus](../specs/components/agent-consensus.md), [decision-pipeline](../specs/components/decision-pipeline.md), [agent-mailroom](../specs/components/agent-mailroom.md), [agent-org-chart](../specs/components/agent-org-chart.md), [agent-overlap-map](../specs/components/agent-overlap-map.md), [decision-loop](../specs/components/decision-loop.md), [judge-bracket](../specs/components/judge-bracket.md), [memory-graph](../specs/components/memory-graph.md), [threat-model](../specs/components/threat-model.md), [agent-metro-map](../specs/components/agent-metro-map.md), [case-model](../specs/components/case-model.md), [flow-builder](../specs/components/flow-builder.md), [petri-net](../specs/components/petri-net.md) |
| [Bands](engines/flow.md) | [cache-flow](../specs/components/cache-flow.md), [model-router](../specs/components/model-router.md), [token-flow](../specs/components/token-flow.md) |
| [Cell fields and strips](engines/cells.md) | [model-cascade](../specs/components/model-cascade.md) |
| [Treemaps](engines/treemap.md) | [repo-map](../specs/components/repo-map.md) |
| [Boards and moving cards](engines/board.md) | [context-relay](../specs/components/context-relay.md), [scheduled-runs](../specs/components/scheduled-runs.md) |
| [Text that streams or changes](engines/stream.md) | [agent-cursors](../specs/components/agent-cursors.md) |
| [Charts](engines/chart.md) | [belief-trail](../specs/components/belief-trail.md), [model-usage](../specs/components/model-usage.md), [tool-call-lens](../specs/components/tool-call-lens.md) |
| [Tables and grids](engines/table.md) | [model-fit](../specs/components/model-fit.md) |
| [Inputs and forms](engines/form.md) | [integration-picker](../specs/components/integration-picker.md), [billing-schedule](../specs/components/billing-schedule.md) |
| [One-off scenes](engines/stage.md) | [handoff-relay](../specs/components/handoff-relay.md), [self-review-loop](../specs/components/self-review-loop.md), [agent-finder](../specs/components/agent-finder.md) |

## Wave 5: Pages (20)

Blocks. They only put together what exists.

Sizes: 1 S, 9 M, 8 L, 2 XL

| Family | In this order |
| --- | --- |
| [Boards and moving cards](engines/board.md) | [task-board](../specs/blocks/task-board.md) |
| [One-off scenes](engines/stage.md) | [agent-gallery](../specs/blocks/agent-gallery.md) |
| [Sidebars and compositions](engines/shell.md) | [agent-overview](../specs/blocks/agent-overview.md), [automation-sidebar](../specs/blocks/automation-sidebar.md), [kpi-board](../specs/blocks/kpi-board.md), [mission-timeline](../specs/blocks/mission-timeline.md), [platform-sidebar](../specs/blocks/platform-sidebar.md), [pricing-plans](../specs/blocks/pricing-plans.md), [research-sidebar](../specs/blocks/research-sidebar.md), [support-sidebar](../specs/blocks/support-sidebar.md), [workflow-monitor](../specs/blocks/workflow-monitor.md), [agent-ops-sidebar](../specs/blocks/agent-ops-sidebar.md), [app-directory](../specs/blocks/app-directory.md), [client-context](../specs/blocks/client-context.md), [invoice-credit](../specs/blocks/invoice-credit.md), [live-session](../specs/blocks/live-session.md), [metrics-dashboard](../specs/blocks/metrics-dashboard.md), [mission-control](../specs/blocks/mission-control.md), [revenue-chat](../specs/blocks/revenue-chat.md), [run-inspector](../specs/blocks/run-inspector.md) |

## What depends on what

Only these need others from this list. Everything else needs just the kernel and the components that ship as source.

| Item | Needs |
| --- | --- |
| [kpi-chart](../specs/components/kpi-chart.md) | `trend-chart` |
| [approval-gates](../specs/components/approval-gates.md) | `inline-diff` |
| [agent-overview](../specs/blocks/agent-overview.md) | `tool-activity`, `agent-time-split`, `token-budget`, `latency-range`, `run-transit`, `run-window` |
| [kpi-board](../specs/blocks/kpi-board.md) | `stat-card`, `trend-chart` |
| [mission-timeline](../specs/blocks/mission-timeline.md) | `agent-recap`, `agent-lanes`, `agent-inbox` |
| [workflow-monitor](../specs/blocks/workflow-monitor.md) | `computer-use`, `workflow-run-timeline` |
| [client-context](../specs/blocks/client-context.md) | `combobox`, `stat-card` |
| [live-session](../specs/blocks/live-session.md) | `collaboration-stream`, `agent-steering`, `context-window` |
| [metrics-dashboard](../specs/blocks/metrics-dashboard.md) | `stat-card`, `trend-chart` |
| [mission-control](../specs/blocks/mission-control.md) | `agent-recap`, `agent-fleet`, `agent-inbox` |
| [revenue-chat](../specs/blocks/revenue-chat.md) | `trend-chart`, `stat-card`, `chat-composer`, `breakdown-chart` |
| [run-inspector](../specs/blocks/run-inspector.md) | `agent-tree`, `trace-waterfall` |
