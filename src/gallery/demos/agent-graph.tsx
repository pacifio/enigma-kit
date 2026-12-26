import { useEffect, useState } from "react";
import { BubbleChatIcon, Database01Icon, File01Icon, Globe02Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentGraph, type GraphCall, type GraphNode } from "@/components/ui/agent-graph";
import { Button } from "@/components/ui/button-clean";
import { Label, Stack } from "../kit";

const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const NODES: GraphNode[] = [
  { id: "lead", kind: "agent", name: "Lead", status: "running", activity: "Reading the notes", detail: "Large", cost: 0.09 },
  { id: "scout", kind: "agent", name: "Researcher", status: "running", activity: "Comparing three plans", detail: "Small", cost: 0.12 },
  { id: "writer", kind: "agent", name: "Writer", status: "queued", activity: "Waits for the numbers", detail: "Large", cost: 0.02 },
  { id: "data", kind: "agent", name: "Analyst", status: "running", activity: "Adding up last quarter", detail: "Small", cost: 0.05 },
  { id: "web", kind: "tool", name: "Web search", icon: icon(Globe02Icon), detail: "Reads the public web" },
  { id: "files", kind: "tool", name: "Notes", icon: icon(File01Icon), detail: "The team's shared folder" },
  { id: "sql", kind: "tool", name: "Orders", icon: icon(Database01Icon), detail: "Read only" },
  { id: "mail", kind: "tool", name: "Mail", icon: icon(Mail01Icon), detail: "Writes drafts, sends nothing" },
  { id: "you", kind: "person", name: "You" },
];
const LINKS: [string, string][] = [["lead", "scout"], ["lead", "writer"], ["lead", "data"], ["lead", "you"], ["scout", "web"], ["scout", "files"], ["writer", "files"], ["writer", "mail"], ["data", "sql"]];
const STORY: [from: string, to: string, label: string][] = [["lead", "scout", "Compare the three plans"], ["scout", "web", "pricing pages"], ["lead", "data", "What did the old plan cost us?"], ["data", "sql", "orders, last quarter"], ["scout", "files", "notes from May"], ["writer", "mail", "draft to the customer"]];
const story = (step: number): GraphCall[] => Array.from({ length: Math.ceil(step / 2) }, (_, i) => {
  const [from, to, label] = STORY[i % STORY.length];
  const over = i * 2 + 1 < step;
  return { id: `c${i}`, from, to, label, at: i * 4_000, status: over ? "done" : "running", end: over ? i * 4_000 + 1_800 : undefined };
});
const TROUBLE = NODES.map((n): GraphNode => (n.id === "scout" ? { ...n, status: "failed", activity: "Web search doesn't answer" } : n.id === "lead" ? { ...n, status: "waiting", activity: "May it use the paid report?" } : n));
const BROKEN: GraphCall[] = [{ id: "a", from: "scout", to: "web", at: 1_000, end: 31_000, status: "failed", label: "pricing pages" }, { id: "b", from: "lead", to: "you", at: 33_000, status: "waiting", label: "The report costs $40" }];
const MANY: GraphNode[] = [
  { id: "l", kind: "agent", name: "Research lead", status: "running", activity: "Collecting what the regions found" },
  ...Array.from({ length: 14 }, (_, i): GraphNode => ({ id: `r${i}`, kind: "agent", name: i === 1 ? "Wettbewerbsbeobachtung für den deutschsprachigen Raum" : `Region ${i + 1}`, status: i === 12 ? "waiting" : i % 3 ? "running" : "done", activity: i === 1 ? "Comparing the prices of forty-one shops line by line, including shipping and returns" : "Reading price lists" })),
];

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(7);
  const [note, setNote] = useState("");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => n + 1), 2_000);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <AgentGraph
        title="Which plan fits?" nodes={NODES} links={LINKS} calls={story(step)} now={step * 2_000}
        renderDetails={(n) => n.kind === "agent" && <Button size="sm" variant="secondary" onClick={() => setNote(n.id)}>{note === n.id ? "Paused" : "Pause"}</Button>}
      />
      <Stack gap={8}><Label>One needs you, one failed</Label><AgentGraph title="Which plan fits?" nodes={TROUBLE} links={LINKS} calls={BROKEN} now={60_000} /></Stack>
      <Stack gap={8}><Label>One agent, two tools</Label><AgentGraph title="Sort the inbox" nodes={[{ id: "solo", kind: "agent", name: "Sorter", status: "running", activity: "Reading message 41 of 214" }, { id: "in", kind: "tool", name: "Mail", icon: icon(Mail01Icon) }, { id: "chat", kind: "tool", name: "Chat", icon: icon(BubbleChatIcon) }]} links={[["solo", "in"], ["solo", "chat"]]} /></Stack>
      <Stack gap={8}><Label>Too many for a graph</Label><AgentGraph title="Compare prices" nodes={MANY} links={MANY.slice(1).map((n) => ["l", n.id])} limit={5} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentGraph nodes={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentGraph nodes={[]} /></Stack>
    </Stack>
  );
}
