import { useEffect, useState } from "react";
import { AgentGroup, type GroupAgent } from "@/components/ui/agent-group";
import { Label, Stack } from "../kit";

const lead: GroupAgent = { id: "lead", name: "Planner" };
/** Somebody's own logo in place of the mark */
const Leaf = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="var(--ds-green)" aria-hidden="true"><path d="M2 12C1 6 5 2 12 2c0 7-4 11-10 10Z" /></svg>;
const work: GroupAgent[] = [
  { id: "scout", name: "Scout", task: "Collect the competitors' prices" },
  { id: "leaf", name: "Leaf", logo: <Leaf />, task: "Check the plan names" },
  { id: "coder", name: "Coder", task: "Build the yearly switch" },
];
/** How the work goes on: who has done what, and the last message */
const PLAY: { status: GroupAgent["status"][]; message: { from: string; to: string; text: string } }[] = [
  { status: ["running", "queued", "queued"], message: { from: "lead", to: "scout", text: "Collect the prices of the five nearest competitors, yearly plans only" } },
  { status: ["running", "running", "queued"], message: { from: "lead", to: "leaf", text: "Check that our plan names aren't taken by any of them" } },
  { status: ["done", "running", "running"], message: { from: "scout", to: "lead", text: "14 prices collected, 3 of them changed this week. Two competitors hide the yearly price behind a form" } },
  { status: ["done", "done", "running"], message: { from: "leaf", to: "lead", text: "All three names are free" } },
  { status: ["done", "done", "done"], message: { from: "coder", to: "lead", text: "The switch is in, with tests" } },
];
const many: GroupAgent[] = ["Scout", "Coder", "Tester", "Writer", "Reader", "Mapper", "Editor", "Critic", "Binder", "Linter", "Porter"].map((name, i) => ({ id: name.toLowerCase(), name, task: `Translate chapter ${i + 1}`, status: i < 4 ? "done" : i < 7 ? "running" : "queued" }));

export default function Demo({ still }: { still?: boolean }) {
  const [at, setAt] = useState(2);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setAt((n) => (n + 1) % PLAY.length), 3200);
    return () => clearInterval(id);
  }, [still]);
  const { status, message } = PLAY[at];
  const agents = work.map((a, i) => ({ ...a, status: status[i] }));
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: 32, width: 760, maxWidth: "100%" }}>
      <Stack gap={24} style={{ flex: "1 1 316px", minWidth: 0, gridTemplateColumns: "minmax(0, 1fr)", justifyItems: "start" }}>
        <AgentGroup title="Pricing launch" lead={lead} agents={agents} message={message} />
        <AgentGroup title="Pricing launch" lead={lead} agents={agents} message={message} defaultOpen />
        <AgentGroup title="Release notes" lead={lead} agents={[]} defaultOpen />
      </Stack>
      <Stack gap={24} style={{ flex: "1 1 316px", minWidth: 0, gridTemplateColumns: "minmax(0, 1fr)", justifyItems: "start" }}>
        <Stack gap={6} style={{ justifyItems: "start" }}>
          <Label>Eleven agents, one that needs you, all done, none yet, on its way</Label>
          <AgentGroup title="Handbook in Spanish" lead={lead} agents={many} />
          <AgentGroup title="Invoices" lead={lead} agents={[{ ...work[0], status: "done" }, { ...work[2], status: "waiting" }]} />
          <AgentGroup title="Audit" lead={lead} agents={[{ ...work[0], status: "done" }]} />
          <AgentGroup title="Release notes" lead={lead} agents={[]} />
          <AgentGroup title="Tests" lead={lead} agents={[]} loading />
        </Stack>
        <AgentGroup
          title="Abrechnungsunterlagen der Rechtsschutzversicherung prüfen" lead={lead} defaultOpen
          agents={[{ id: "scout", name: "Scout", task: "Read every contract since 2019 and note which ones renew by themselves", status: "waiting" }, { id: "tester", name: "Rechtsschutzversicherungsspezialist", task: "Compare", status: "failed" }]}
          message={{ from: "scout", to: "Maya", text: "There are 312 contracts. Should I read all of them, or only those that are still running?" }}
        />
        <AgentGroup title="Handbook in German" lead={lead} agents={[]} loading defaultOpen />
      </Stack>
    </div>
  );
}
