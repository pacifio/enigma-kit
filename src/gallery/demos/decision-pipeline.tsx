import { useEffect, useState } from "react";
import { CreditCardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { DecisionPipeline, type PipelineEnd, type PipelineInput, type PipelineStep } from "@/components/ui/decision-pipeline";
import { Label, Stack } from "../kit";

const INPUT: PipelineInput = { id: "r1", title: "Charged twice", text: "Hi, I see two charges of $38 on my card from this morning. Can you give one back?", source: "Mail" };
const STEPS: PipelineStep[] = [
  { id: "extract", name: "Extract", kind: "extract", ask: "Amount and plan", status: "done", model: "Small", values: [{ name: "amount", value: "$38" }, { name: "plan", value: "Pro" }], time: 420, cost: 0.0002 },
  { id: "check", name: "Check", kind: "check", ask: "Charged twice?", status: "done", model: "Small", values: [{ name: "charged twice", value: "yes", confidence: 0.97 }], time: 310, cost: 0.0001 },
  { id: "infer", name: "Infer", kind: "infer", ask: "Does the refund policy cover it?", status: "done", model: "Large", values: [{ name: "covered", value: "yes", confidence: 0.92 }, { name: "rule", value: "Double charges, within 30 days" }], time: 1_380, cost: 0.0021 },
  { id: "route", name: "Route", kind: "route", ask: "Where does it go?", status: "done", model: "Small", values: [{ name: "to", value: "refund", confidence: 0.94 }], time: 290, cost: 0.0001 },
];
const REFUND: PipelineEnd = { kind: "tool", name: "Payments", label: "Refund $38", icon: <HugeiconsIcon icon={CreditCardIcon} size={16} strokeWidth={1.8} />, status: "done" };
const ADA: PipelineEnd = { kind: "person", name: "Ada Lind", label: "Decides about $380", status: "waiting" };
const at = (step: number): PipelineStep[] => STEPS.map((s, i) => (i < step ? s : { id: s.id, name: s.name, kind: s.kind, ask: s.ask, status: i === step ? "running" : "queued" }));
const UNSURE: PipelineStep[] = [
  { ...STEPS[0], values: [{ name: "amount", value: "$380" }, { name: "order number" }] },
  { ...STEPS[1], values: [{ name: "charged twice", value: "yes", confidence: 0.71 }] },
  { id: "infer", name: "Infer", kind: "infer", ask: "Does the refund policy cover it?", status: "skipped" },
  { ...STEPS[3], cost: undefined, values: [{ name: "to", value: "a person", confidence: 0.88 }] },
];
const LONG = "The customer asks for the difference between the yearly and the monthly price for eleven months, and names a call from March in which that was promised";

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(2);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => (n + 1) % 7), 1_500);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <DecisionPipeline title="Refund request" input={INPUT} steps={at(step)} end={step < 5 ? { ...REFUND, status: step === 4 ? "running" : "queued" } : REFUND} />
      <Stack gap={8}><Label>One value is missing, one call wasn't needed, and it ends with a person</Label><DecisionPipeline title="Refund request" input={{ ...INPUT, id: "r2" }} steps={UNSURE} end={ADA} /></Stack>
      <Stack gap={8}><Label>One call failed</Label><DecisionPipeline title="Refund request" input={{ ...INPUT, id: "r3" }} steps={[STEPS[0], { ...STEPS[1], status: "failed", values: undefined, error: "The payment list didn't load", cost: undefined, time: 8_000 }]} /></Stack>
      <Stack gap={8}><Label>Many calls and very long values</Label><DecisionPipeline title="Vertragsprüfung" input={{ id: "r4", title: "Preisdifferenz aus dem Rahmenvertrag", text: LONG, source: "Letter" }}
        steps={Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, name: i === 1 ? "Vertragsbestandteile zuordnen" : `Check ${i + 1}`, ask: "Is there a promise in writing?", status: "done", time: 700 + i * 90, cost: 0.0004, values: i === 2 ? [{ name: "claim", value: LONG }] : i === 4 ? [{ name: "Kundennummer", value: "DE-4000-8812-0093-AVX" }, { name: "since", value: "2019" }, { name: "seats", value: "240" }] : [{ name: "written", value: i % 2 ? "yes" : "no" }] }))} /></Stack>
      <Stack gap={8}><Label>Loading</Label><DecisionPipeline title="Refund request" steps={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><DecisionPipeline title="Refund request" steps={[]} /></Stack>
    </Stack>
  );
}
