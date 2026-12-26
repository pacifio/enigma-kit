import { useEffect, useRef, useState } from "react";
import { FlowBuilder, type FlowField, type FlowStatus, type FlowStep } from "@/components/ui/flow-builder";
import { Label, Stack } from "../kit";

const FIELDS: FlowField[] = [
  { id: "size", label: "Company size", ops: ["is over", "is under"], values: ["50", "200", "1,000"] },
  { id: "country", label: "Country", ops: ["is", "is not"], values: ["Germany", "France", "Japan"] },
];
const LEADS: FlowStep[] = [
  { id: "form", kind: "trigger", title: "Demo request sent", detail: "From the pricing page", icon: "form" },
  { id: "research", kind: "agent", title: "Look up the company", detail: "Size, country, tools it uses", note: "Reads the company's website", agentId: "scout" },
  { id: "size", kind: "branch", title: "How big is it?", detail: "Splits by company size", paths: [
    { id: "sales", label: "Sales", when: { field: "size", op: "is over", value: "200" }, steps: [
      { id: "brief", kind: "agent", title: "Write a brief", detail: "One page for the first call", agentId: "writer" },
      { id: "assign", kind: "action", title: "Ask Ada Lind", detail: "Takes the call or passes it on", icon: "person" },
    ] },
    { id: "self", label: "Self-serve", steps: [{ id: "mail", kind: "action", title: "Send an email", detail: "Link to a trial", icon: "mail" }, { id: "wait", kind: "wait", title: "Wait", detail: "3 days" }] },
  ] },
];
const PASSED: Record<string, FlowStatus> = { form: "done", research: "done", size: "done", brief: "done", assign: "done" };
const LONG: FlowStep[] = [
  { id: "t", kind: "trigger", title: "Rechnungseingangsprüfung beginnt", detail: "Sobald eine Datei im Ordner Eingang liegt", icon: "webhook" },
  { id: "b", kind: "branch", title: "Woher kommt die Rechnung?", detail: "Teilt nach Land", paths: ["Deutschland", "Frankreich", "Japan", "Alle übrigen Länder"].map((label, i) => ({ id: `p${i}`, label, steps: i === 2 ? [] : [{ id: `s${i}`, kind: "agent" as const, title: "Zahlungseingangsbestätigung abgleichen", detail: "Vergleicht Betrag, Datum und Verwendungszweck", agentId: `s${i}` }] })) },
];

/** Goes through the flow the way a server would report it */
function useTest() {
  const [status, setStatus] = useState<Record<string, FlowStatus>>({});
  const timer = useRef(0);
  const stop = () => { window.clearInterval(timer.current); setStatus({}); };
  const start = () => {
    const way = Object.keys(PASSED);
    let n = 0;
    const tick = () => {
      setStatus(Object.fromEntries(way.slice(0, n + 1).map((id, i) => [id, i < n ? "done" : "running"])));
      if (n++ >= way.length) window.clearInterval(timer.current);
    };
    window.clearInterval(timer.current);
    tick();
    timer.current = window.setInterval(tick, 1100);
  };
  useEffect(() => () => window.clearInterval(timer.current), []);
  return { status, start, stop };
}

export default function Demo({ still }: { still?: boolean }) {
  const test = useTest();
  return (
    <Stack gap={36} width={820}>
      <FlowBuilder title="Demo requests" defaultSteps={LEADS} fields={FIELDS} status={still ? undefined : test.status} onRun={test.start} onStop={test.stop} />
      <Stack gap={8}><Label>A test runs</Label><FlowBuilder title="Demo requests" defaultSteps={LEADS} fields={FIELDS} status={{ form: "done", research: "running" }} onStop={() => {}} /></Stack>
      <Stack gap={8}><Label>The test passed. It shows the way it took</Label><FlowBuilder title="Demo requests" defaultSteps={LEADS} fields={FIELDS} status={PASSED} onRun={() => {}} /></Stack>
      <Stack gap={8}><Label>Four paths, long names, one failed</Label><FlowBuilder title="Rechnungen" defaultSteps={LONG} status={{ t: "done", b: "done", s0: "failed" }} errors={{ s0: "The bank closed the connection after 12 of 40 entries" }} onRun={() => {}} /></Stack>
      <Stack gap={8}><Label>Only to look at</Label><FlowBuilder title="Weekly report" steps={[{ id: "a", kind: "trigger", title: "On a schedule", detail: "Every Monday at 9 AM", icon: "schedule" }, { id: "b", kind: "agent", title: "Write the report", agentId: "writer" }]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><FlowBuilder title="Demo requests" loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><FlowBuilder /></Stack>
    </Stack>
  );
}
