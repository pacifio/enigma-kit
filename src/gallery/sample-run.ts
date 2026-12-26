import { useEffect, useState } from "react";
import type { Agent, Run, RunStatus, Span, SpanKind } from "@/kernel";

/*
 * One invented run for every demo, so a tree, a waterfall and an inbox show the same work. Times are ms from the
 * start of the run. `sampleRun(now)` gives the run as it stood at that moment – pass a fixed now for tests and
 * screenshots, or use useSampleRun() to watch it happen.
 */

export const agents: Agent[] = [
  { id: "lead", name: "Lead", role: "Plans and merges", model: "Large", color: "var(--ds-agent-1)" },
  { id: "scout", name: "Scout", role: "Finds the cause", model: "Small", parentId: "lead", color: "var(--ds-agent-2)" },
  { id: "coder", name: "Coder", role: "Writes the fix", model: "Large", parentId: "lead", color: "var(--ds-agent-4)" },
  { id: "tester", name: "Tester", role: "Runs the suite", model: "Small", parentId: "coder", color: "var(--ds-agent-5)" },
  { id: "writer", name: "Writer", role: "Drafts the note", model: "Small", parentId: "lead", color: "var(--ds-agent-3)" },
];

type Step = [id: string, parentId: string | undefined, agentId: string, kind: SpanKind, name: string, start: number, end: number, cost: number, tokens: number, extra?: Partial<Span>];
const steps: Step[] = [
  ["run", undefined, "lead", "agent", "Fix the checkout total", 0, 96_000, 0, 0, { detail: "Customers with a coupon pay a cent too much" }],
  ["plan", "run", "lead", "llm", "Plan the work", 400, 6_200, 0.031, 5_400, { model: "Large", output: "1. Reproduce  2. Fix rounding  3. Test  4. Release note" }],
  ["scout", "run", "scout", "agent", "Find where the cent comes from", 6_600, 31_000, 0, 0],
  ["s1", "scout", "scout", "tool", "search_code", 7_000, 7_900, 0, 0, { input: { query: "applyCoupon", limit: 20 }, output: { files: 4, matches: 11 } }],
  ["s2", "scout", "scout", "tool", "read_file", 8_200, 8_500, 0, 0, { input: { path: "src/cart/total.ts" } }],
  ["s3", "scout", "scout", "llm", "Compare rounding steps", 8_900, 21_400, 0.012, 9_800, { model: "Small" }],
  ["s4", "scout", "scout", "tool", "run_tests", 21_900, 29_800, 0, 0, { input: { suite: "cart" }, output: { passed: 47, failed: 1 } }],
  ["coder", "run", "coder", "agent", "Round once, at the end", 31_400, 84_000, 0, 0],
  ["c1", "coder", "coder", "llm", "Write the change", 31_800, 46_000, 0.084, 12_600, { model: "Large" }],
  ["c2", "coder", "coder", "tool", "edit_file", 46_300, 46_900, 0, 0, { input: { path: "src/cart/total.ts" }, output: "+6 −9" }],
  ["tester", "coder", "tester", "agent", "Prove it with the suite", 47_200, 78_000, 0, 0],
  ["t1", "tester", "tester", "tool", "run_tests", 47_600, 55_300, 0, 0, { status: "failed", error: "cart.test.ts:88 expected 41.60, received 41.61", attempt: 1, input: { suite: "cart" } }],
  ["t2", "tester", "tester", "llm", "Read the failure", 55_600, 60_200, 0.006, 4_100, { model: "Small" }],
  ["t3", "tester", "tester", "tool", "run_tests", 60_600, 76_800, 0, 0, { attempt: 2, input: { suite: "cart" }, output: { passed: 48, failed: 0 } }],
  ["writer", "run", "writer", "agent", "Draft the release note", 48_000, 64_000, 0, 0],
  ["w1", "writer", "writer", "llm", "Write two sentences", 48_400, 62_900, 0.004, 1_900, { model: "Small" }],
  ["ask", "run", "lead", "human", "Merge to main", 84_600, 93_000, 0, 0],
  ["merge", "run", "lead", "tool", "merge_pull_request", 93_300, 95_200, 0, 0, { input: { number: 482, base: "main" } }],
];
export const RUN_LENGTH = 96_000;

export function sampleRun(now: number): Run {
  const spans: Span[] = steps
    .filter(([, , , , , start]) => start <= now)
    .map(([id, parentId, agentId, kind, name, start, end, cost, tokens, extra]) => {
      const over = end <= now;
      const { status, error, output, ...rest } = extra ?? {};
      const live: RunStatus = kind === "human" ? "waiting" : "running";
      const share = over ? 1 : (now - start) / (end - start);
      return { id, parentId, agentId, kind, name, start, end: over ? end : undefined, status: over ? (status ?? "done") : live, cost: cost * share, tokensIn: Math.round(tokens * 0.8 * share), tokensOut: Math.round(tokens * 0.2 * share), ...rest, ...(over ? { error, output } : {}) };
    });
  const asked = now >= 84_600;
  return {
    id: "run-418",
    title: "Fix the checkout total",
    status: now >= RUN_LENGTH ? "done" : asked && now < 93_000 ? "waiting" : "running",
    startedAt: 0,
    endedAt: now >= RUN_LENGTH ? RUN_LENGTH : undefined,
    agents,
    spans,
    approvals: asked ? [{ id: "merge", agentId: "lead", spanId: "ask", title: "Merge #482 into main", detail: "Rounds the coupon once, at the end", risk: "medium", status: now >= 93_000 ? "approved" : "pending", at: 84_600, preview: [{ id: "1", label: "src/cart/total.ts", meta: "+6 −9" }, { id: "2", label: "src/cart/cart.test.ts", meta: "+14 −0" }] }] : [],
  };
}

/** Plays the run at `speed` and starts over a moment after it ends. Still (at `from`) when `play` is false */
export function useSampleRun({ from = 58_000, speed = 2, play = true } = {}): { run: Run; now: number } {
  const [now, setNow] = useState(from);
  useEffect(() => {
    if (!play) return;
    const id = setInterval(() => setNow((n) => (n > RUN_LENGTH + 8_000 ? 0 : n + 250 * speed)), 250);
    return () => clearInterval(id);
  }, [play, speed]);
  return { run: sampleRun(now), now: Math.min(now, RUN_LENGTH) };
}
