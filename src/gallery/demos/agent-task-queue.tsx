import { useEffect, useRef, useState } from "react";
import { AgentTaskQueue, type QueueJob } from "@/components/ui/agent-task-queue";
import { Label, Stack } from "../kit";

const support = { id: "support", name: "Support agent", color: "var(--ds-agent-3)" };
const start = Date.now();
const jobs: QueueJob[] = [
  { id: "refund", title: "Refund order 4821", text: "The blender arrived cracked. Check the photos, pay $84.20 back to the card and tell the customer when it lands.", eta: 28_000, tools: 4 },
  { id: "late", title: "Answer about a late delivery", text: "Order 4790 is three days late. Look up the last scan and write back with a new date.", eta: 25_000, tools: 2 },
  { id: "address", title: "Change a shipping address", text: "The customer moved. The parcel leaves tonight.", eta: 12_000, tools: 1 },
  { id: "coupon", title: "Pay a cent back to 11 customers", text: "Everyone who used a coupon while the total was wrong.", eta: 40_000, tools: 11 },
  { id: "invoice", title: "Send an invoice again", text: "With the company name on it this time.", eta: 9000, tools: 2 },
];
const long: QueueJob[] = [
  { id: "l0", title: "Recalculate the Rechnungspositionszusammenfassung for every customer of the old shop", text: "Only for customers who were moved over and pay by invoice. Compare each total with the one in the archive, and put the ones that differ on a list for the accountants instead of changing them.", eta: 7_400_000, tools: 1204 },
  ...Array.from({ length: 41 }, (_, i): QueueJob => ({ ...jobs[1 + (i % 4)], id: `l${i + 1}`, eta: i % 5 === 3 ? undefined : jobs[1 + (i % 4)].eta })),
];

/** A support agent that works through its jobs, six times as fast as a real one, and waits while somebody looks */
function Live() {
  const [queue, setQueue] = useState(jobs);
  const [began, setBegan] = useState(() => Date.now() - 12_000);
  const [done, setDone] = useState(7);
  const [now, setNow] = useState(() => Date.now());
  const held = useRef(false);
  useEffect(() => {
    const id = setInterval(() => setNow((n) => n + 1500), 250);
    return () => clearInterval(id);
  }, []);
  const eta = queue[0]?.eta ?? 10_000;
  const progress = (now - began) / eta;
  useEffect(() => {
    // A second at the end, so that the check is seen
    if (progress < 1.2 || held.current || !queue.length) return;
    setQueue((q) => [...q.slice(1), { ...q[0], id: `${q[0].id.split("+")[0]}+${done}` }]);
    setBegan(now);
    setDone((d) => d + 1);
  }, [progress, queue, now, done]);
  return <AgentTaskQueue agent={support} jobs={queue} progress={progress} startedAt={began} now={Math.min(now, began + eta)} done={done} onJobsChange={setQueue} onHoldChange={(h) => void (held.current = h)} />;
}

function Edited({ first, ...rest }: { first: QueueJob[] } & Omit<React.ComponentProps<typeof AgentTaskQueue>, "jobs" | "agent">) {
  const [queue, setQueue] = useState(first);
  return <AgentTaskQueue agent={support} jobs={queue} onJobsChange={setQueue} onHoldChange={() => {}} {...rest} />;
}

export default function Demo({ still }: { still?: boolean }) {
  const now = still ? start : undefined;
  return (
    <Stack width={400} gap={28}>
      {still ? <Edited first={jobs} progress={0.62} startedAt={start - 17_000} now={now} done={7} /> : <Live />}
      <div><Label>Open, and the agent needs you</Label><Edited first={jobs} defaultOpen status="waiting" startedAt={start - 21_000} now={start} done={7} /></div>
      <div><Label>Far too many, and very long</Label><Edited first={long} defaultOpen limit={4} progress={0.08} startedAt={start - 610_000} now={now} /></div>
      <div><Label>One, longer than expected</Label><AgentTaskQueue agent={support} jobs={jobs.slice(2, 3)} startedAt={start - 41_000} now={now} done={11} /></div>
      <div><Label>On its way</Label><AgentTaskQueue agent={support} jobs={[]} loading /></div>
      <div><Label>Nothing to do</Label><AgentTaskQueue agent={support} jobs={[]} done={12} /></div>
    </Stack>
  );
}
