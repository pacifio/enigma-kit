# Sidebars and compositions

Sidebars, dashboards and whole pages, made of components that exist by now. The last wave.

## Rules

- **No new drawing here.** If a block needs a chart or a list that doesn't exist, build that component first. A block is a grid, a selection and some wiring.
- **The block owns what its parts share**: the selected agent, the time range, the filter. It hands each part its slice.
- **Slices come from one `Run`** through pure selectors, in the same render. An approval decided in the side list has to be gone from the middle at once, not a moment later.
- **Container queries, not screen widths.** A block sits next to a sidebar on one page and alone on another.
- **On a phone, columns become tabs**, not one very long page. What needs a person is the first tab.
- Counts in a sidebar are capped at 99+ and change without moving anything.
- Old numbers stay, dimmed, until the new ones are there. No page full of skeletons on every range change.

## Skeleton: one selection, three parts

```tsx
"use client";

import { useMemo } from "react";
import { needsYou, Style, useControllable, type Run } from "@/kernel";
import { AgentTree } from "@/components/ui/agent-tree";
import { ApprovalCard } from "@/components/ui/approval-card";
import { TraceWaterfall } from "@/components/ui/trace-waterfall";

/** Everything one agent and the agents under it did. null keeps the whole run */
export function sliceFor(run: Run, agentId: string | null): Run {
  if (!agentId) return run;
  const keep = new Set([agentId]);
  // Parents come before their children often, but not always, so go round until nothing is added
  for (let size = 0; size !== keep.size; ) {
    size = keep.size;
    for (const a of run.agents) if (a.parentId && keep.has(a.parentId)) keep.add(a.id);
  }
  const spans = run.spans.filter((s) => keep.has(s.agentId));
  const ids = new Set(spans.map((s) => s.id));
  // A span whose parent was cut becomes a root of its own
  return { ...run, spans: spans.map((s) => (s.parentId && !ids.has(s.parentId) ? { ...s, parentId: undefined } : s)), approvals: run.approvals?.filter((a) => keep.has(a.agentId)) };
}

export function Control({ run, now, selected: selectedProp, onSelect, onDecide }: { run: Run; now: number; selected?: string | null; onSelect?: (id: string | null) => void; onDecide: (approvalId: string, decision: "approved" | "denied") => Promise<void> }) {
  const [selected, setSelected] = useControllable<string | null>(selectedProp, null, onSelect);
  const slice = useMemo(() => sliceFor(run, selected), [run, selected]);
  return (
    <div className="ds-control">
      <Style name="control">{css}</Style>
      <AgentTree run={run} now={now} selected={selected} onSelect={(id) => setSelected(id === selected ? null : id)} />
      <TraceWaterfall run={slice} now={now} />
      <aside aria-label="Needs you">
        {needsYou(slice).map((a) => <ApprovalCard key={a.id} title={a.title} description={a.detail} risk={a.risk} details={a.preview} onDecide={(d) => onDecide(a.id, d)} />)}
        {!needsYou(slice).length && <p>Nothing needs you right now.</p>}
      </aside>
    </div>
  );
}
const css = `
.ds-control { container-type: inline-size; display: grid; gap: 16px; }
.ds-control > aside { display: grid; gap: 12px; align-content: start; }
`;
```

## Sidebars

Five blocks are side menus. The first one you build puts their common part into `src/blocks/sidebar-frame.tsx`; the others only fill it.

- `SidebarFrame` takes `collapsed`, `onCollapsedChange`, `header`, `children`, `footer` and a `label` for its `<nav>`. `SidebarSection` takes a title and folds. `SidebarItem` takes an icon, a label, an optional count and `current`.
- Collapsed it is a 52px rail. Icons sit on the same vertical line in both states, so nothing moves sideways, and labels become tooltips.
- It starts from Beautiful UI's `src/beautiful/sidebar-nav.tsx`, which gets that alignment right.
- The current page has `aria-current="page"`. The state survives a reload; the caller stores it.
- It isn't in the catalog, so its first line is `"use client"; // check-ok: catalog – shared frame of the five sidebars`

## The app around it

`app-shell`, `nav-panel`, `scroll-fade`, `linear-fade` and `code-tabs` are components of this kit. The gallery is made of them.

| You need | Take |
| --- | --- |
| A page that lies raised beside a side panel, with a bar that content scrolls under, and a drawer on a phone | `AppShell` |
| A long menu with search and groups that fold | `NavPanel`. For a short product menu with a rail, take the sidebar frame above |
| A list that runs out softly instead of being cut | `ScrollFade`. It fades only the ends that hide something |
| A fade over an edge of anything that stands on one color | `LinearFade` |
| Code in several languages or package managers | `CodeTabs` |

No blur at an edge: it is worked out again in every frame that something moves under it, and a gradient is not.

## Traps

- Three copies of "how many need you" with three definitions. There is one: `needsYou`.
- Fetching inside a block. The page fetches; the block gets data and callbacks.

## The 18 members, in build order

| Order | Spec | Wave | Size | Kernel |
| --- | --- | --- | --- | --- |
| 157 | [Agent Overview](../../specs/blocks/agent-overview.md) | 5 | S | `useSize` |
| 158 | [Automation Sidebar](../../specs/blocks/automation-sidebar.md) | 5 | M | `useControllable`, `useRoving`, `AgentMark`, `formatCount` |
| 159 | [KPI Board](../../specs/blocks/kpi-board.md) | 5 | M | `useControllable`, `useSize` |
| 160 | [Mission Timeline](../../specs/blocks/mission-timeline.md) | 5 | M | `useControllable`, `needsYou` |
| 161 | [Platform Sidebar](../../specs/blocks/platform-sidebar.md) | 5 | M | `useControllable`, `useGlide`, `formatPercent` |
| 162 | [Pricing Plans](../../specs/blocks/pricing-plans.md) | 5 | M | `useControllable`, `useRolling`, `Fold` |
| 163 | [Research Sidebar](../../specs/blocks/research-sidebar.md) | 5 | M | `useControllable`, `useRoving` |
| 164 | [Support Sidebar](../../specs/blocks/support-sidebar.md) | 5 | M | `useControllable`, `useRoving`, `formatPercent` |
| 165 | [Workflow Monitor](../../specs/blocks/workflow-monitor.md) | 5 | M | `useNow`, `linear`, `useFollow` |
| 166 | [Agent Ops Sidebar](../../specs/blocks/agent-ops-sidebar.md) | 5 | L | `useControllable`, `useRoving`, `AgentMark` |
| 167 | [App Directory](../../specs/blocks/app-directory.md) | 5 | L | `useControllable`, `useRoving` |
| 168 | [Client Context](../../specs/blocks/client-context.md) | 5 | L | `formatAgo`, `useControllable`, `useGlide` |
| 169 | [Invoice & Credit Note](../../specs/blocks/invoice-credit.md) | 5 | L | `formatCost`, `useControllable`, `useGlide` |
| 170 | [Live Session](../../specs/blocks/live-session.md) | 5 | L | `useSize`, `useControllable`, `useFollow` |
| 171 | [Metrics Dashboard](../../specs/blocks/metrics-dashboard.md) | 5 | L | `useControllable`, `formatCost`, `formatPercent` |
| 172 | [Mission Control](../../specs/blocks/mission-control.md) | 5 | L | `useControllable`, `needsYou`, `useSize` |
| 173 | [Revenue Chat](../../specs/blocks/revenue-chat.md) | 5 | L | `useWordStream`, `useControllable`, `useDrag`, `useFollow`, `RichText` |
| 174 | [Run Inspector](../../specs/blocks/run-inspector.md) | 5 | XL | `nestSpans`, `layoutTree`, `rollup`, `linear`, `useControllable` |
