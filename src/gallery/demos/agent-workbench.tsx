import { useEffect, useState } from "react";
import { Calendar03Icon, Mail01Icon, Note01Icon, Search01Icon, GridTableIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentWorkbench, type WorkbenchStep, type WorkbenchThing } from "@/components/ui/agent-workbench";
import { Label, Stack } from "../kit";

const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const PERSON = { id: "mira", name: "Mira", message: "Find 30 minutes with the finance team next week, and send them the budget before." };
const AGENT = { id: "assistant", name: "Assistant", model: "Large", role: "Works in your mail and calendar", color: "var(--ds-agent-1)" };
const FILES: WorkbenchThing[] = [
  { id: "budget", name: "budget-q4.xlsx", icon: icon(GridTableIcon), about: "48 KB", details: [{ label: "Added", value: "Today, by Mira" }] },
  { id: "notes", name: "last-meeting.md", icon: icon(Note01Icon), about: "3 KB" },
];
const TOOLS: WorkbenchThing[] = [
  { id: "calendar", name: "Calendar", icon: icon(Calendar03Icon), about: "Reads and books", details: [{ label: "Account", value: "Work" }] },
  { id: "mail", name: "Mail", icon: icon(Mail01Icon), about: "Reads and sends" },
  { id: "search", name: "Web search", icon: icon(Search01Icon), about: "Reads the public web" },
];
const STORY: [text: string, past: string, at?: string][] = [
  ["Reading the request", "Read the request", "mira"],
  ["Reading the budget", "Read the budget", "budget"],
  ["Checking next week", "Checked next week", "calendar"],
  ["Comparing three free slots", "Compared three free slots"],
  ["Booking Tuesday, 10:00", "Booked Tuesday, 10:00", "calendar"],
  ["Sending the budget", "Sent the budget", "mail"],
];
/** The first steps, the last of them still running */
const steps = (upTo: number, last: WorkbenchStep["status"] = "running"): WorkbenchStep[] => STORY.slice(0, upTo).map(([text, past, at], i) => ({ id: `${i}`, at, text: i === upTo - 1 && last !== "done" ? text : past, status: i === upTo - 1 ? last : "done" }));
const MANY = (n: number, name: string, about: string): WorkbenchThing[] => Array.from({ length: n }, (_, i) => ({ id: `${name}${i}`, name: i === 1 ? `Kundenstammdatensynchronisierung ${name}` : `${name} ${i + 1}`, about }));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(3);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((s) => (s >= STORY.length + 1 ? 1 : s + 1)), 2_500);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <AgentWorkbench title="Plan the meeting" agent={AGENT} person={PERSON} files={FILES} tools={TOOLS} steps={step > STORY.length ? steps(STORY.length, "done") : steps(step)} />
      <Stack gap={8}><Label>Needs you</Label><AgentWorkbench title="Plan the meeting" agent={AGENT} person={PERSON} files={FILES} tools={TOOLS} steps={[...steps(5, "done"), { id: "ask", at: "mail", text: "May it write to four people?", status: "waiting" }]} /></Stack>
      <Stack gap={8}><Label>Nothing given, and a tool failed</Label><AgentWorkbench title="Watch the prices" agent={{ ...AGENT, id: "prices", name: "Price watch", model: undefined }} tools={TOOLS.slice(2)} steps={[{ id: "a", at: "search", text: "Read 12 shops", status: "done" }, { id: "b", at: "search", text: "Shop 13 doesn't answer", status: "failed" }]} /></Stack>
      <Stack gap={8}><Label>Far too many, long names, one from further down in use</Label><AgentWorkbench title="Rechnungsprüfung" agent={{ ...AGENT, id: "audit", name: "Rechnungsprüfungsassistent" }} person={{ id: "theo", name: "Theo", message: "Please go through every invoice of the last two years, line by line, and compare them with the contracts, the delivery notes and the payments, then write down whatever doesn't fit together, however small it is." }} files={MANY(31, "Invoice", "PDF, 120 KB")} tools={MANY(9, "Ledger", "Reads one region")} steps={[{ id: "x", at: "Invoice3", text: "Compared the fourth invoice with the delivery notes and the contract from the spring", status: "done" }, { id: "y", at: "Ledger7", text: "Looking up what was paid in the eighth region", status: "running" }]} /></Stack>
      <Stack gap={8}><Label>No tools, no files, not started</Label><AgentWorkbench title="Draft" agent={{ id: "writer", name: "Writer" }} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentWorkbench agent={AGENT} loading /></Stack>
    </Stack>
  );
}
