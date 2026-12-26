import { useEffect, useState } from "react";
import { AgentConsensus, type ConsensusAgent, type ConsensusOption, type ConsensusVote } from "@/components/ui/agent-consensus";
import { agents } from "../sample-run";
import { Label, Stack } from "../kit";

const OPTIONS: ConsensusOption[] = [
  { id: "end", label: "Round once, at the end", detail: "One line of code, all totals change by a cent at most" },
  { id: "line", label: "Round every line", detail: "As the invoices do it today" },
  { id: "cents", label: "Count in whole cents", detail: "No rounding at all, but 40 files change" },
];
const WHY: Record<string, string> = { end: "It is the smallest change that makes the failing order right", line: "The invoices already do it, and both have to show the same total", cents: "Every other way only moves the lost cent somewhere else" };
const ids = agents.map((a) => a.id);
/** Each step one agent says or changes something */
const STORY: { round: number; picks: (string | undefined)[] }[] = [
  { round: 1, picks: [undefined, undefined, undefined, undefined, undefined] },
  { round: 1, picks: ["end", undefined, undefined, undefined, undefined] },
  { round: 1, picks: ["end", "cents", undefined, undefined, undefined] },
  { round: 1, picks: ["end", "cents", "end", undefined, undefined] },
  { round: 1, picks: ["end", "cents", "end", "line", undefined] },
  { round: 1, picks: ["end", "cents", "end", "line", "line"] },
  { round: 2, picks: ["end", "cents", "end", "line", "line"] },
  { round: 2, picks: ["end", "end", "end", "line", "line"] },
  { round: 2, picks: ["end", "end", "end", "end", "line"] },
];
const votesOf = (picks: (string | undefined)[]): ConsensusVote[] => picks.map((p, i) => ({ agentId: ids[i], optionId: p, reason: p && WHY[p] }));
const MANY: ConsensusAgent[] = Array.from({ length: 23 }, (_, i) => ({ id: `m${i}`, name: i === 1 ? "Wettbewerbsbeobachtung für den deutschsprachigen Raum" : `Reviewer ${i + 1}`, model: i % 3 ? "Small" : "Large", role: "Reads the contract" }));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(4);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => (n + 1) % (STORY.length + 2)), 1_800);
    return () => clearInterval(id);
  }, [still]);
  const at = STORY[Math.min(step, STORY.length - 1)];
  return (
    <Stack gap={36} width={760}>
      <AgentConsensus question="Where should the total be rounded?" agents={agents} options={OPTIONS} votes={votesOf(at.picks)} round={at.round} />
      <Stack gap={8}><Label>Agreed, with one against</Label><AgentConsensus question="Where should the total be rounded?" agents={agents} options={OPTIONS} votes={votesOf(["end", "end", "end", "end", "line"])} /></Stack>
      <Stack gap={8}><Label>Everyone answered and no agreement. One agent failed</Label><AgentConsensus question="Where should the total be rounded?" round={3} agents={agents.map((a) => (a.id === "writer" ? { ...a, status: "failed" } : a))} options={OPTIONS} votes={votesOf(["end", "cents", "end", "line", undefined])} /></Stack>
      <Stack gap={8}><Label>Far too many, long names, and two thirds needed</Label><AgentConsensus
        question="Can the customer leave the contract before December, and what would it cost them according to paragraph 14?" agents={MANY} limit={6} quorum={2 / 3}
        options={Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, label: i === 0 ? "Yes, with three months' notice in writing to the registered office" : `Reading ${i + 1}` }))}
        votes={MANY.map((m, i) => ({ agentId: m.id, optionId: i % 5 === 4 ? `o${(i % 9) + 1}` : "o0", reason: "Paragraph 14 names the first of a quarter, and the amendment from May doesn't replace that sentence but adds a second one to it" }))}
      /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentConsensus question="Where should the total be rounded?" agents={[]} options={[]} votes={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentConsensus agents={[]} options={[]} votes={[]} /></Stack>
    </Stack>
  );
}
