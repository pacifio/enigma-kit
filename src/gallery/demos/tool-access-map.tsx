import { useEffect, useState } from "react";
import { BrowserIcon, CodeIcon, Database01Icon, File01Icon, GitMergeIcon, Mail01Icon, Rocket01Icon, Search01Icon, TestTube01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { ToolAccessMap, type AccessTool, type MapAgent, type ToolCall } from "@/components/ui/tool-access-map";
import { sampleRun } from "../sample-run";
import { Label, Stack } from "../kit";

const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const TOOLS: AccessTool[] = [
  { id: "search_code", name: "Code search", icon: icon(Search01Icon), what: "Finds text in the code", writes: false },
  { id: "read_file", name: "Files", icon: icon(File01Icon), what: "Reads any file", writes: false },
  { id: "edit_file", name: "Editor", icon: icon(CodeIcon), what: "Changes files on the branch", writes: true },
  { id: "run_tests", name: "Test runner", icon: icon(TestTube01Icon), what: "Runs a suite", writes: false },
  { id: "merge_pull_request", name: "Merge", icon: icon(GitMergeIcon), what: "Merges into a branch", writes: true },
  { id: "deploy", name: "Deploy", icon: icon(Rocket01Icon), what: "Releases to customers", writes: true },
  { id: "query_orders", name: "Orders", icon: icon(Database01Icon), what: "Reads every customer's orders", writes: false },
  { id: "send_mail", name: "Mail", icon: icon(Mail01Icon), what: "Sends as support" },
];
const ACCESS: Record<string, Pick<MapAgent, "tools" | "task">> = {
  coder: { task: "Rounds once, at the end", tools: ["search_code", "read_file", "edit_file", "run_tests", "deploy", "query_orders"] },
  scout: { task: "Finds where the cent comes from", tools: ["search_code", "read_file", "run_tests"] },
  tester: { task: "Proves it with the suite", tools: ["read_file", "run_tests"] },
};
/** The sample run, with a few calls of the coder's own */
const mapRun = (now: number, more: ToolCall[] = []): { agents: MapAgent[]; spans: ToolCall[] } => {
  const { agents, spans } = sampleRun(now);
  const own: ToolCall[] = [
    { id: "x1", agentId: "coder", kind: "tool", name: "read_file", status: "done", start: 32_000, end: 32_300, input: { path: "src/cart/total.ts" }, output: "export function total(items, coupon) {\n  …" },
    { id: "x2", agentId: "coder", kind: "tool", name: "run_tests", status: "failed", start: 47_600, end: 55_300, input: { suite: "cart" }, error: "cart.test.ts:88 expected 41.60, received 41.61" },
    { id: "x3", agentId: "coder", kind: "tool", name: "run_tests", status: "done", start: 56_000, end: 58_100, input: { suite: "cart", only: "coupon" }, output: { passed: 6, failed: 0 } },
    { id: "x4", agentId: "coder", kind: "tool", name: "run_tests", status: now > 62_000 ? "done" : "running", start: 59_000, end: now > 62_000 ? 62_000 : undefined, input: { suite: "all" }, output: now > 62_000 ? { passed: 412, failed: 0 } : undefined },
  ];
  return { agents: ["coder", "scout", "tester"].map((id) => ({ ...agents.find((a) => a.id === id)!, ...ACCESS[id], status: id === "scout" || now > 70_000 ? "done" : "running" })), spans: [...spans, ...own.filter((s) => s.start <= now), ...more] };
};
const MANY: AccessTool[] = Array.from({ length: 26 }, (_, i) => ({ id: `t${i}`, name: i === 2 ? "Kundenstammdatenverwaltung (Testsystem)" : `Region ${i + 1}`, what: "Reads the price lists" }));
const wait = () => new Promise((done) => setTimeout(done, 700));

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(60_000);
  const [replays, setReplays] = useState<ToolCall[]>([]);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((n) => (n > 80_000 ? 46_000 : n + 1_000)), 1_000);
    return () => clearInterval(id);
  }, [still]);
  const replay = async (call: ToolCall, input: unknown) => {
    await wait();
    setReplays((r) => [...r, { ...call, id: `${call.id} again ${r.length}`, input, error: undefined, output: "Same as before", status: "done", start: 70_000 + r.length * 1_000, end: 70_400 + r.length * 1_000, replayOf: call.id }]);
  };
  const failing = mapRun(56_000);
  return (
    <Stack gap={36} width={760}>
      <ToolAccessMap run={mapRun(now, replays)} tools={TOOLS} onReplay={replay} onRevoke={wait} />
      <Stack gap={8}><Label>Over, and the last call failed. Removing fails</Label><ToolAccessMap run={{ agents: [{ ...failing.agents[0], status: "failed" }], spans: failing.spans.filter((s) => s.id !== "x3") }} tools={TOOLS} onReplay={() => Promise.reject(new Error("The test server doesn't answer."))} onRevoke={() => Promise.reject(new Error("Only an admin can change what this agent may do."))} /></Stack>
      <Stack gap={8}><Label>One tool, waiting for you</Label><ToolAccessMap run={{ agents: [{ id: "writer", name: "Writer", status: "waiting", task: "Drafts the note", tools: ["web"] }], spans: [{ id: "w", agentId: "writer", kind: "tool", name: "web", status: "waiting", start: 3_000, input: "checkout rounding" }] }} tools={[{ id: "web", name: "Web", icon: icon(BrowserIcon), writes: false }]} /></Stack>
      <Stack gap={8}><Label>Far too many, long names</Label><ToolAccessMap run={{ agents: [{ id: "prices", name: "Wettbewerbsbeobachtung", model: "Large", status: "done", tools: MANY.map((t) => t.id).filter((_, i) => i % 5) }], spans: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, agentId: "prices", kind: "tool", name: `t${i % 4 === 3 ? 21 : i % 4}`, status: "done", start: i * 1_000, end: i * 1_000 + 300 })) }} tools={MANY} limit={8} onRevoke={wait} /></Stack>
      <Stack gap={8}><Label>Loading</Label><ToolAccessMap run={{ agents: [], spans: [] }} tools={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><ToolAccessMap run={{ agents: [], spans: [] }} tools={[]} /></Stack>
    </Stack>
  );
}
