import { PricingPlans, type Plan, type PlanLine } from "@/blocks/pricing-plans";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LINES: PlanLine[] = [
  { id: "agents", label: "Agents" }, { id: "runs", label: "Runs a month" }, { id: "kept", label: "Runs are kept" },
  { id: "approve", label: "Approvals before anything is sent", detail: true }, { id: "trace", label: "Traces with cost per step", detail: true }, { id: "sso", label: "Sign-in through your company", detail: true }, { id: "region", label: "Data stays in the EU", detail: true }, { id: "help", label: "Answer to a question", detail: true },
];
const PLANS: Plan[] = [
  { id: "solo", name: "Solo", description: "For one person and the agents next to them.", monthly: 1200, yearly: 12_000, values: { agents: "3", runs: "500", kept: "7 days", approve: true, trace: false, sso: false, region: false, help: "2 days" } },
  { id: "team", name: "Team", description: "For a group that shares agents and signs off together.", monthly: 4900, yearly: 49_200, recommended: "You have 6 people and 11 agents. This is the smallest plan with room for both.", values: { agents: "20", runs: "10,000", kept: "90 days", approve: true, trace: true, sso: false, region: true, help: "8 hours" } },
  { id: "scale", name: "Company", description: "For several teams, with rules of their own.", monthly: 18_000, yearly: 180_000, values: { agents: "No limit", runs: "100,000", kept: "2 years", approve: true, trace: true, sso: true, region: true, help: "1 hour" } },
];
const NOTE = "All prices are without tax. You can cancel until the day before the next charge.";
const LONG: Plan[] = [
  { ...PLANS[0], id: "l1", name: "Kleinunternehmen und Vereine", monthly: 0, yearly: 0, description: undefined },
  { ...PLANS[1], id: "l2", name: "Genossenschaftsverwaltungsgesellschaften", description: "Für Verbände, die Agenten gemeinsam betreiben und jede Freigabe nach dem Vier-Augen-Prinzip dokumentieren müssen.", monthly: 9900, yearly: 99_500, recommended: undefined, values: { ...PLANS[1].values, runs: "10,000, then $2 per 1,000" } },
  { ...PLANS[2], id: "l3", name: "Archive", description: "Sold by the year.", monthly: null, yearly: 240_000 },
  { ...PLANS[2], id: "l4", name: "Your own servers", description: "It runs where you want it to.", monthly: null, yearly: null, action: "Talk to us" },
];

export default function Demo() {
  return (
    <Stack gap={48} width={800}>
      <PricingPlans plans={PLANS} lines={LINES} subtitle="Every plan has every kind of agent. They differ in how many, how often and how long." note={NOTE} onChoose={(id) => wait(900).then(() => { if (id === "scale") throw new Error("The checkout didn't open. Nothing was charged. Try again in a minute."); })} />
      <Stack gap={12}><Label>By the month, open, for somebody who has one already</Label><PricingPlans title="Change your plan" plans={PLANS} lines={LINES} defaultPeriod="monthly" defaultOpen={PLANS.map((p) => p.id)} current={{ plan: "solo", period: "yearly" }} onChoose={() => wait(900)} /></Stack>
      <Stack gap={12}><Label>Four, with long names, a rounded price, one only by the year and one without a price</Label><PricingPlans title="Tarife" plans={LONG} lines={LINES} currency="EUR" defaultPeriod="yearly" onChoose={() => wait(900)} /></Stack>
      <Stack gap={12}><Label>One</Label><PricingPlans title="Keep going" plans={[PLANS[1]]} lines={LINES.slice(0, 3)} onChoose={() => wait(900)} /></Stack>
      <Stack gap={12}><Label>On its way, and none</Label><PricingPlans plans={[]} lines={LINES} loading /><PricingPlans plans={[]} lines={LINES} /></Stack>
    </Stack>
  );
}
