import { BookOpen01Icon, Bug01Icon, CreditCardIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { DecisionLoop, type LoopAction, type LoopEvent, type LoopRule } from "@/components/ui/decision-loop";
import { Label, Stack } from "../kit";

const icon = (i: typeof Bug01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const ACTIONS: LoopAction[] = [
  { id: "refund", name: "Refund", via: "Payments", icon: icon(CreditCardIcon) },
  { id: "reply", name: "Reply", via: "Help pages", icon: icon(BookOpen01Icon) },
  { id: "bug", name: "Bug report", via: "Tracker", icon: icon(Bug01Icon) },
];
const field = (e: LoopEvent, label: string) => e.fields?.find((f) => f.label === label)?.value ?? "";
const RULES: LoopRule[] = [
  { id: "amount", code: "amount <= 50", why: "Bigger refunds go to a person", test: (e) => Number(field(e, "Amount").slice(1) || 0) <= 50 },
  { id: "age", code: "account_age > 30 days", why: "New accounts are looked at first", test: (e) => !field(e, "Customer").startsWith("new") },
];
const EVENTS: LoopEvent[] = [
  { id: "e1", title: "Charged twice", source: "Mail", text: "I see two charges of $38 from this morning. Can you refund one?", fields: [{ label: "Amount", value: "$38" }, { label: "Customer", value: "for 2 years" }], decision: { choice: "refund", scores: { refund: 0.94, reply: 0.04, bug: 0.02 } }, outcome: "right" },
  { id: "e2", title: "Order never came", source: "Chat", text: "The parcel is lost, I want my $240 back.", fields: [{ label: "Amount", value: "$240" }, { label: "Customer", value: "for 5 months" }], decision: { choice: "refund", scores: { refund: 0.91, reply: 0.07, bug: 0.02 } }, outcome: "right" },
  { id: "e3", title: "Export stops", source: "Mail", text: "The export ends at row 5,000, or is that a limit of my plan?", decision: { choice: "bug", scores: { refund: 0.01, reply: 0.41, bug: 0.58 } }, outcome: "wrong" },
  { id: "e4", title: "How do I add a seat?", source: "Chat", text: "Two people join us next week.", decision: { choice: "reply", scores: { refund: 0.01, reply: 0.97, bug: 0.02 } } },
];
const MODEL = { id: "triage", name: "Ticket triage", model: "Small" };
const LEAD = { name: "Ada Lind" };
const MANY: LoopAction[] = Array.from({ length: 11 }, (_, i) => ({ id: `a${i}`, name: i === 1 ? "Rückerstattung veranlassen" : `Queue ${i + 1}`, via: "Tickets" }));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={36} width={760}>
      <DecisionLoop title="Support tickets" events={EVENTS} actions={ACTIONS} rules={RULES} model={MODEL} person={LEAD} autoPlay={!still} />
      <Stack gap={8}><Label>A rule stopped it, step it by hand</Label><DecisionLoop title="Support tickets" events={EVENTS.slice(1)} actions={ACTIONS} rules={RULES} model={MODEL} person={LEAD} autoPlay={false} /></Stack>
      <Stack gap={8}><Label>One event, no rules but the threshold, and it was wrong</Label><DecisionLoop title="Support tickets" events={[EVENTS[2]]} actions={ACTIONS} model={MODEL} person={LEAD} defaultThreshold={0.5} autoPlay={false} /></Stack>
      <Stack gap={8}><Label>Many actions, long names</Label><DecisionLoop title="Kundenanfragen" autoPlay={false} model={{ ...MODEL, name: "Vorsortierung Kundenservice" }} person={{ name: "Theodora Papadopoulou-Richardson" }} actions={MANY}
        events={[{ id: "l", title: "Rückfrage zur Rechnung vom vergangenen Donnerstag", source: "Letter", text: "The customer asks for the difference between the yearly and the monthly price for eleven months, and names a call in which that was promised.", decision: { choice: "a7", scores: { a7: 0.88, a1: 0.07, a0: 0.02 } } }]}
        rules={[{ id: "l1", code: "customer.contract.valid_until >= invoice.date", test: () => true }, { id: "l2", code: "!customer.flags.includes('disputed_before')", why: "Whoever disputed an invoice before gets an answer from a person, and one that names the earlier case", test: () => false }, { id: "l3", code: "tickets_open < 3", test: () => true }]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><DecisionLoop title="Support tickets" events={[]} actions={ACTIONS} rules={RULES} model={MODEL} person={LEAD} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><DecisionLoop title="Support tickets" events={[]} actions={ACTIONS} rules={RULES} model={MODEL} person={LEAD} /></Stack>
    </Stack>
  );
}
