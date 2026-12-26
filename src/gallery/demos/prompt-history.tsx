import { useEffect, useRef, useState } from "react";
import { PromptHistory, type PromptTurn } from "@/components/ui/prompt-history";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const writer = agents[4];
const start: PromptTurn[] = [
  { id: "p1", title: "Draft the release note for the checkout fix", at: 0, files: ["notes/", "notes/release-418.md", "notes/changes.csv"], cost: 0.04 },
  { id: "p2", parentId: "p1", title: "Make it shorter", at: 60_000, files: ["notes/release-418.md"], cost: 0.02 },
  { id: "p3", parentId: "p2", title: "Add the German version", at: 120_000, files: ["notes/release-418.de.md"], cost: 0.03 },
  { id: "p4", parentId: "p1", title: "Make it friendlier", at: 180_000, files: ["notes/release-418.md"], cost: 0.02 },
  { id: "p5", parentId: "p4", title: "Say who was affected", at: 240_000, status: "running" },
];
const mixed: PromptTurn[] = [
  { id: "m1", title: "Which customers with a coupon paid a cent too much last week, and what would it cost to send the difference back to every one of them", at: 0, files: ["exports/customers-with-a-coupon-week-51.xlsx"], cost: 0.31 },
  { id: "m2", parentId: "m1", title: "Write to them", at: 1, status: "stopped" },
  { id: "m3", parentId: "m1", title: "Write to them, in the language they ordered in", at: 2, status: "failed", cost: 0.01 },
];
const long: PromptTurn[] = Array.from({ length: 24 }, (_, i) => ({ id: `l${i}`, parentId: i ? `l${i - 1}` : undefined, title: ["Check the totals again", "Now the shipping cost", "And with two coupons", "Compare it with last month"][i % 4], at: i, cost: 0.01 + (i % 3) / 100 }));

function Live({ still }: { still?: boolean }) {
  const [turns, setTurns] = useState(start);
  const [head, setHead] = useState("p5");
  const count = useRef(6);
  // The demo's agent answers whatever is being written after a while
  const writing = turns.find((t) => t.status === "running")?.id;
  useEffect(() => {
    if (!writing || still) return;
    const id = setTimeout(() => setTurns((all) => all.map((t) => (t.id === writing ? { ...t, status: "done", files: ["notes/release-418.md"], cost: 0.02 } : t))), 6000);
    return () => clearTimeout(id);
  }, [writing, still]);
  return (
    <PromptHistory
      chat="Checkout release note" agent={writer} turns={turns} head={head}
      onEdit={async (turn, prompt) => {
        await wait(400);
        const id = `p${count.current++}`;
        setTurns((all) => [...all.map((t) => (t.status === "running" ? { ...t, status: "stopped" as const } : t)), { id, parentId: turn.parentId, title: prompt, at: all.length * 60_000, status: "running" }]);
        setHead(id);
      }}
      onOpen={(turn) => setHead(turn.id)}
    />
  );
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={520}>
      <Live still={still} />
      <PromptHistory title="Refunds" turns={mixed} onEdit={() => wait(600).then(() => { throw new Error("The chat is closed. Open it again to send."); })} onOpen={() => {}} />
      <Label>Only to read, one prompt</Label>
      <PromptHistory title="Prices" turns={[{ id: "o", title: "List the prices that end in .99", at: 0, cost: 0.004 }]} />
      <Label>A long chat</Label>
      <PromptHistory title="Totals" limit={6} turns={long} onEdit={() => {}} />
      <Label>Loading, and nothing yet</Label>
      <PromptHistory turns={[]} loading />
      <PromptHistory turns={[]} />
    </Stack>
  );
}
