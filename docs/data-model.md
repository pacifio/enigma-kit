# Data model

Every agent component takes a slice of one type, `Run` in `src/kernel/model.ts`. Map your backend to it once, and every component in the kit can show it.

```ts
Run       { id, title, status, startedAt, endedAt?, agents, spans, approvals?, handoffs?, checkpoints?, messages?, context? }
Agent     { id, name, role?, model?, color?, parentId? }              // who started whom
Span      { id, parentId?, agentId, kind, name, status, start, end?, … }  // agent | llm | tool | human
Approval  { id, agentId, spanId?, title, risk, status, at, expiresAt?, preview? }
```

## Units

| | |
| --- | --- |
| `Run.startedAt`, `endedAt` | Epoch milliseconds |
| Everything inside a run (`start`, `end`, `at`, `expiresAt`) | Milliseconds since the run started |
| `cost` | US dollars, as a number |
| `cost` and tokens on a span | That span's **own**. `rollup` adds up branches; a sum that comes in already added is counted twice |
| `end` | Left out while it runs. Not 0, not "now" |

## Status

| Status | Label | Means |
| --- | --- | --- |
| `queued` | Queued | Will run, nothing to do |
| `running` | Running | Working right now |
| `waiting` | Needs you | Stands still until a **person** acts. Waiting for a tool or another agent is `running` |
| `paused` | Paused | A person stopped it and can continue |
| `done` | Done | Finished as intended |
| `failed` | Failed | Ended with an error. `error` says which |
| `stopped` | Stopped | Ended by a person |
| `skipped` | Skipped | Turned out not to be needed |

Your backend's words stay in the backend. Translate them at the edge and let `STATUS` supply label, tone and color.

## Questions with one answer

Two components that count differently cost trust. Use these instead of filtering by hand.

| Question | Function |
| --- | --- |
| What needs a person? | `needsYou(run)` |
| What did this branch cost? | `rollup(node)` |
| What state is this branch in? | `branchStatus(node)` – waiting wins, then failed, then running |
| How long is the run? | `runLength(spans, now)` |
| How long did anyone work, with parallel work counted once? | `unionLength(intervals)` |
| What decided when it ended? | `criticalPath(spans)` |
| The tree, or its visible rows | `nestSpans(spans)`, `flatten(roots, folded)` |

`nestSpans` returns spans whose parent hasn't arrived as `orphans`. Don't draw them at the top level for a moment; wait for the parent.

## From OpenTelemetry

Names from the GenAI semantic conventions (status: development, so check them against your version).

| Here | There |
| --- | --- |
| `Run.id` | Trace id |
| `Span.id`, `parentId` | Span id, parent span id |
| `start`, `end` | Start and end time minus the root span's start. They are nanoseconds there |
| `kind: "agent"` | `gen_ai.operation.name` is `invoke_agent` or `invoke_workflow` |
| `kind: "llm"` | `chat`, `generate_content` or `text_completion` |
| `kind: "tool"` | `execute_tool`, and `retrieval` or `embeddings` if you want to show them |
| `kind: "human"` | No convention. Put a span of your own around the wait |
| `agentId` | `gen_ai.agent.id` or `gen_ai.agent.name`, taken from the nearest agent span above |
| `name` | `gen_ai.tool.name` for a tool, otherwise the span's name |
| `model` | `gen_ai.response.model`, or `gen_ai.request.model` |
| `tokensIn`, `tokensOut` | `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens` |
| `input`, `output` | `gen_ai.tool.call.arguments`, `gen_ai.tool.call.result`, if you record content |
| `status: "failed"`, `error` | Span status Error with its description, or `error.type` |
| `cost` | Not part of it. Tokens times your price list, with cached input (`gen_ai.usage.cache_read.input_tokens`) priced on its own |

A span is normally exported when it ends. For a live view you also need to hear about the start: send your own event, or use a span processor's start hook.

## From AG-UI

| Event | What it does to the run |
| --- | --- |
| `RunStarted` | A new run with `runId`, running |
| `SubagentStarted` | Adds an agent (`subagentRunId`, `name`, parent from `parentSubagentRunId`) and its `agent` span |
| `ToolCallStart` | Adds a `tool` span: `toolCallId`, `toolCallName`, running |
| `ToolCallArgs` | Appends `delta` to the arguments. Parse them when they are complete |
| `ToolCallEnd` | The arguments are complete. The call itself still runs |
| `ToolCallResult` | Ends the span, with `content` as its output |
| `TextMessageStart` … `End` | The text for response-stream and ai-answer |
| `ReasoningStart` … `End` | thinking-state |
| `StepStarted`, `StepFinished` | Steps for agent-trail |
| `RunFinished` with `outcome.type` `"interrupt"` | Waiting. One approval per entry in `interrupts` |
| `RunFinished` otherwise | Done |
| `SubagentError`, `RunError` | Failed, with `message` |

## Live updates

Keep the run in one reducer, `(run, event) => run`, and test it without a browser.

- **Find by id, then add or change.** Events arrive twice after a reconnect.
- **Don't trust the order.** A child can arrive before its parent, an end before its start.
- **A finished thing stays finished.** A late "running" doesn't bring it back.
- **Use the server's clock** for `start` and `end`. For `now`, keep the difference between server and browser and add it.
- **Collect updates.** A hundred tokens a second don't need a hundred renders: gather them and update once per frame.
- **Never delete.** Something that is gone is `skipped` or `stopped`.
