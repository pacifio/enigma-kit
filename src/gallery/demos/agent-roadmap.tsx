import { AgentRoadmap, type RoadmapLane } from "@/components/ui/agent-roadmap";
import { addDays, localDay } from "@/kernel";
import { Label, Stack } from "../kit";

const TODAY = "2026-04-22";
const by = (id: string, name: string, n: number) => ({ id, name, color: `var(--ds-agent-${n})` });
const lanes: RoadmapLane[] = [
  { id: "node", name: "Move 1,284 repos to the new runtime", agent: by("migrator", "Migrator", 1), start: "2026-03-02", target: "2026-05-15", end: "2026-06-26", progress: 0.42, progressLabel: "539 of 1,284 repos", detail: "Repo 540: fixing two tests" },
  { id: "schema", name: "New schema for orders", agent: by("coder", "Coder", 4), start: "2026-03-09", target: "2026-04-10", end: "2026-04-08", progress: 1 },
  { id: "backfill", name: "Backfill old orders", agent: by("indexer", "Indexer", 5), start: "2026-04-13", target: "2026-05-29", end: "2026-05-27", progress: 0.21, progressLabel: "8.4M of 40M orders", dependsOn: ["schema"] },
  { id: "translate", name: "Translate the help center into German", agent: by("writer", "Writer", 3), start: "2026-04-06", target: "2026-05-22", progress: 0.55, needs: "Is it “Sie” or “du”? 214 articles wait for the answer." },
  { id: "switch", name: "Switch the checkout over", agent: by("lead", "Lead", 2), start: "2026-06-01", target: "2026-06-19", progress: 0, dependsOn: ["backfill", "node"] },
  { id: "drop", name: "Remove the old runtime", agent: by("migrator", "Migrator", 1), start: "2026-07-06", target: "2026-07-17", progress: 0, dependsOn: ["switch"] },
];
const many: RoadmapLane[] = Array.from({ length: 26 }, (_, i) => {
  const start = addDays("2025-02-03", i * 21);
  return { id: `c${i}`, name: `Contracts of supplier ${i + 1}`, agent: by(`r${i % 5}`, `Reader ${(i % 5) + 1}`, (i % 5) + 1), start, target: addDays(start, 60), end: i === 20 ? addDays(start, 91) : undefined, progress: start > TODAY ? 0 : addDays(start, 60) < TODAY ? 1 : 0.4 };
});

/** Without `today` it is the real one */
function Now({ still }: { still?: boolean }) {
  const today = still ? TODAY : localDay(Date.now());
  return <AgentRoadmap title="This month" today={still ? TODAY : undefined} lanes={[{ id: "a", name: "Read the invoices of last year", agent: by("scout", "Scout", 2), start: addDays(today, -8), target: addDays(today, 12), progress: 0.4 }]} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={760}>
      <AgentRoadmap lanes={lanes} today={TODAY} onOpen={() => {}} />
      <Label>One failed, one is past its target, and one has no dates yet</Label>
      <AgentRoadmap
        title="Data team" today={TODAY}
        lanes={[
          { id: "a", name: "Zusammenführung der Kundenstammdaten aus vierzehn Landesgesellschaften", agent: by("merger", "Merger", 6), start: "2026-04-01", target: "2026-04-17", progress: 0.9, detail: "13 of 14 countries are in" },
          { id: "b", name: "Clean up the event log", agent: by("cleaner", "Cleaner", 7), start: "2026-04-06", target: "2026-04-28", progress: 0.3, status: "failed", detail: "The export stopped at 2.1 TB: the disk is full. Make room and start it again." },
          { id: "c", name: "Index the archive", agent: by("indexer", "Indexer", 5), start: "", target: "", progress: 0 },
        ]}
      />
      <Label>A year and a half, 26 lanes: whoever is late stays</Label>
      <AgentRoadmap title="Contracts" lanes={many} today={TODAY} limit={7} />
      <Label>One lane, loading, and nothing planned</Label>
      <Now still={still} />
      <AgentRoadmap lanes={[]} loading />
      <AgentRoadmap lanes={[]} />
    </Stack>
  );
}
