import { useEffect, useState } from "react";
import { BubbleChatIcon, Call02Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentRouter, type RouterAgent, type RouterRequest } from "@/components/ui/agent-router";
import { Label, Stack } from "../kit";

const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const ROUTER = { id: "router", name: "Router", model: "Small" };
const AGENTS: RouterAgent[] = [
  { id: "billing", name: "Billing", model: "Large", status: "running", activity: "Refunding order 1093", queue: 2 },
  { id: "tech", name: "Tech support", model: "Large", status: "running", activity: "Reading the error log" },
  { id: "sales", name: "Sales", model: "Small", activity: "Free" },
];
const LEAD = { id: "desk", name: "Support lead" };
const STORY: Omit<RouterRequest, "status">[] = [
  { id: "r1", title: "Refund for order 1093", source: "Mira, by mail", icon: icon(Mail01Icon), to: "billing", confidence: 0.94, scores: { billing: 0.94, tech: 0.12, sales: 0.08 }, reason: "The card was charged twice, and it asks for the money back." },
  { id: "r2", title: "Export stops at row 5,000", source: "Theo, in the chat", icon: icon(BubbleChatIcon), to: "tech", confidence: 0.88, scores: { billing: 0.05, tech: 0.88, sales: 0.21 }, reason: "It names an error and a file." },
  { id: "r3", title: "We want to cancel, or a better price", source: "Ada, by phone", icon: icon(Call02Icon), to: "desk", confidence: 0.46, scores: { billing: 0.46, tech: 0.04, sales: 0.41 }, reason: "It could be a cancellation or a new offer." },
  { id: "r4", title: "Price for 200 seats", source: "Kim, by mail", icon: icon(Mail01Icon), to: "sales", confidence: 0.97, scores: { billing: 0.2, tech: 0.02, sales: 0.97 }, reason: "It asks for an offer." },
];
/** One more beat per step: read, then sent on */
const story = (step: number): RouterRequest[] => {
  const at = Math.floor(step / 2);
  return Array.from({ length: at + 1 }, (_, i): RouterRequest => {
    const r = STORY[i % 4];
    return { ...r, id: `${r.id}-${i}`, status: i === at && step % 2 === 0 ? "routing" : r.to === "desk" && i >= at - 2 ? "escalated" : i < at - 2 ? "done" : "routed" };
  }).reverse().slice(0, 8);
};
const NOTES: RouterRequest[] = [{ ...STORY[2], status: "escalated" }, { ...STORY[1], id: "x", status: "routed", to: "sales", correctedFrom: "tech" }, { ...STORY[0], status: "done" }];

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(3);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => n + 1), 2_500);
    return () => clearInterval(id);
  }, [still]);
  const move = () => new Promise<void>((done) => setTimeout(done, 600));
  return (
    <Stack gap={36} width={760}>
      <AgentRouter title="Support inbox" router={ROUTER} agents={AGENTS} person={LEAD} requests={story(step)} onReroute={move} />
      <Stack gap={8}><Label>One was too unsure, one was corrected</Label><AgentRouter title="Support inbox" router={ROUTER} agents={AGENTS} person={LEAD} requests={NOTES} onReroute={move} /></Stack>
      <Stack gap={8}><Label>Far too many, long names, and moving one fails</Label><AgentRouter
        title="Rechnungsprüfung und Zahlungsverkehr" router={ROUTER} person={LEAD} onReroute={async () => { throw new Error("Region 3 is switched off. Pick another agent."); }}
        agents={Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, name: i === 1 ? "Forderungsmanagement Österreich" : `Region ${i + 1}`, activity: "Checking invoices" }))}
        requests={Array.from({ length: 23 }, (_, i) => ({ id: `q${i}`, title: i === 1 ? "Is it possible to split the invoice for March over three departments and two years?" : `Invoice ${4_800 + i}`, status: i === 9 ? "escalated" : i ? "routed" : "routing", to: i === 9 ? "desk" : `a${i % 12}`, confidence: i === 9 ? 0.31 : 0.8 }))}
      /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentRouter title="Support inbox" router={ROUTER} agents={AGENTS} person={LEAD} requests={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentRouter title="Support inbox" router={ROUTER} agents={AGENTS} person={LEAD} requests={[]} /></Stack>
    </Stack>
  );
}
