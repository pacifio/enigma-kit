import { useEffect, useState } from "react";
import { ChatIcon, CodeIcon, CustomerSupportIcon, FileEditIcon, GitPullRequestIcon, Megaphone01Icon, PaintBoardIcon, RocketIcon, UserIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentBoard, type BoardAgent, type BoardDestination, type BoardLead, type BoardOutput, type BoardProject, type BoardUpdate } from "@/components/ui/agent-board";
import { Label, Stack } from "../kit";

const icon = (i: typeof CodeIcon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const AGENTS: BoardAgent[] = [
  { id: "builder", name: "Builder", status: "running" },
  { id: "tester", name: "Tester", status: "running" },
  { id: "writer", name: "Writer", status: "waiting" },
  { id: "scout", name: "Scout", status: "done" },
];
const PROJECTS: BoardProject[] = [
  { id: "billing", name: "billing-api", source: "Code host", icon: icon(CodeIcon) },
  { id: "design", name: "Design system", source: "Code host", icon: icon(PaintBoardIcon) },
  { id: "support", name: "Support inbox", source: "Help desk", icon: icon(CustomerSupportIcon), needs: { agent: "writer", text: "Send the outage note to 1,240 customers" } },
];
const OUTPUTS: BoardOutput[] = [{ id: "prs", name: "Pull requests", icon: icon(GitPullRequestIcon) }, { id: "docs", name: "Docs", icon: icon(FileEditIcon) }, { id: "replies", name: "Replies", icon: icon(ChatIcon) }];
const UPDATES: BoardUpdate[] = [
  { id: "u1", agent: "scout", project: "billing", text: "Found three endpoints without a limit" },
  { id: "u2", agent: "builder", project: "billing", text: "Opened the retry for failed webhooks", output: "prs", ref: "#598" },
  { id: "u3", agent: "tester", project: "billing", text: "Added tests for the retry", output: "prs", ref: "#599" },
  { id: "u4", agent: "writer", project: "support", text: "Answered 14 billing tickets", output: "replies", ref: "#4812" },
  { id: "u5", agent: "writer", project: "design", text: "Wrote down when to use a badge", output: "docs" },
  { id: "u6", agent: "builder", project: "design", text: "Moved the select to the new tokens", output: "prs", ref: "#603" },
];
const NEXT: Omit<BoardUpdate, "id">[] = [
  { agent: "tester", project: "design", text: "Checked the select in dark mode", output: "prs", ref: "#604" },
  { agent: "builder", project: "billing", text: "Capped the retry at five tries", output: "prs", ref: "#605" },
  { agent: "writer", project: "support", text: "Answered three more tickets", output: "replies", ref: "#4826" },
];
const LEADS: BoardLead[] = [{ id: "mira", name: "Mira", logo: icon(UserIcon), agents: ["builder", "tester"] }, { id: "planner", name: "Planner", agents: ["writer", "scout"] }];
const GOALS: BoardDestination[] = [{ id: "live", name: "Production", icon: icon(RocketIcon), from: ["prs"] }, { id: "customers", name: "Customers", icon: icon(Megaphone01Icon), from: ["docs", "replies"] }];

const STATES = ["running", "done", "failed", "queued"] as const;
const CREW: BoardAgent[] = Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, name: i === 1 ? "Kundenstammdatensynchronisierung" : `Agent ${i + 1}`, status: STATES[i % 4] }));
const REPOS: BoardProject[] = Array.from({ length: 9 }, (_, i) => ({ id: `p${i}`, name: i === 0 ? "customer-notification-preferences-service" : `service-${i + 1}`, source: "Code host", needs: i === 7 ? { agent: "a9", text: "Drops two columns nobody has read since March, on the primary database, in the maintenance window tonight between two and three, with a copy that is kept for thirty days" } : undefined }));
const WORK: BoardUpdate[] = Array.from({ length: 1_400 }, (_, i) => ({ id: `w${i}`, agent: `a${(i * 7) % 12}`, project: `p${(i * 7 + (i % 3 ? 1 : 0)) % 9}`, text: i % 11 ? `Change ${i + 1}` : `Change ${i + 1}, with a reason that takes more than the two lines a card has for it, which happens`, output: ["prs", "docs", "replies"][i % 3], ref: `#${i + 1}` }));

function Live({ still }: { still?: boolean }) {
  const [updates, setUpdates] = useState(UPDATES);
  const [signed, setSigned] = useState(false);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setUpdates((u) => [...u, { ...NEXT[u.length % NEXT.length], id: `n${u.length}` }].slice(-30)), 4_000);
    return () => clearInterval(id);
  }, [still]);
  return <AgentBoard agents={signed ? AGENTS.map((a) => ({ ...a, status: a.status === "waiting" ? "running" : a.status })) : AGENTS} projects={signed ? PROJECTS.map((p) => ({ ...p, needs: undefined })) : PROJECTS} outputs={OUTPUTS} updates={updates} onReview={() => new Promise<void>((r) => setTimeout(() => { setSigned(true); r(); }, 700))} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={36} width={760}>
      <Live still={still} />
      <Stack gap={8}><Label>With who hands out the work, and where it goes</Label><AgentBoard title="This week" agents={AGENTS.map((a) => ({ ...a, status: "done" }))} projects={PROJECTS.map((p) => ({ ...p, needs: undefined }))} outputs={OUTPUTS} leads={LEADS} destinations={GOALS} updates={UPDATES} /></Stack>
      <Stack gap={8}><Label>Twelve agents, nine projects, 1,400 updates. The sign-off can't be opened</Label><AgentBoard title="Everything" agents={CREW} projects={REPOS} outputs={OUTPUTS} updates={WORK} onReview={() => Promise.reject(new Error("You can't sign off for this service."))} /></Stack>
      <Stack gap={8}><Label>One of each</Label><AgentBoard agents={[{ id: "solo", name: "Solo", status: "running" }]} projects={[{ id: "site", name: "Website" }]} updates={[]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentBoard agents={[]} projects={[]} updates={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentBoard agents={[]} projects={[]} updates={[]} /></Stack>
    </Stack>
  );
}
