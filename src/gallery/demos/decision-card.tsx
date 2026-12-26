import { useState } from "react";
import { answerText, DecisionCard, type Decision } from "@/components/ui/decision-card";
import { TextField } from "@/components/ui/text-field-clean";
import { Label, Stack, Text } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const questions: Decision[] = [
  {
    id: "round", agent: "Coder", question: "Where should the coupon be rounded?", detail: "Fix the checkout total",
    options: [
      { id: "end", title: "Once, at the end", summary: "Matches what the bank charges", recommended: true },
      { id: "item", title: "Per item", summary: "Matches the old receipts, and is a cent off on some orders" },
      { id: "up", title: "Always in the customer's favor" },
    ],
  },
  { id: "note", agent: "Writer", question: "Who reads the release note?", detail: "Release note for 2.4", options: [{ id: "all", title: "All customers" }, { id: "team", title: "Only the team" }] },
  { id: "when", agent: "Lead", question: "When should it go live?", options: [{ id: "now", title: "Now" }, { id: "night", title: "Tonight at 22:00", summary: "Fewest orders are open then", recommended: true }] },
];
const samples: Decision = {
  id: "tone", agent: "Writer", question: "Which opening sounds like you?", ownWords: false,
  options: [
    { id: "plain", title: "Plain", preview: "Some orders with a coupon cost a cent too much. That is fixed." },
    { id: "warm", title: "Warm", preview: "You spotted it before we did: coupons were a cent off. Thank you, it is fixed." },
  ],
};
const long: Decision = {
  id: "long", agent: "Records agent for the northern region", question: "Which of the Rechtsschutzversicherungsgesellschaften should hear about the changed retention period before the new contract starts?", detail: "Everyone on the list gets a registered letter, and a letter can't be taken back once the printer has picked it up on Thursday",
  options: Array.from({ length: 5 }, (_, i) => ({ id: `${i}`, title: `Everyone whose contract ends in quarter ${i + 1}, including the ones that were extended by hand`, summary: "About 3,800 letters, sent over four days, with answers collected in the shared folder", recommended: i === 3 })),
};

export default function Demo() {
  const [open, setOpen] = useState(questions);
  const [thread, setThread] = useState<string[]>([]);
  return (
    <Stack width={460}>
      {thread.map((t) => <Text key={t}>{t}</Text>)}
      <DecisionCard decisions={open} onAnswer={async (d, a) => { await wait(500); setThread((l) => [...l, answerText(d, a)]); setOpen((l) => l.filter((x) => x.id !== d.id)); }} />
      <TextField aria-label="Message" placeholder="Message. Typing 2 here answers nothing" />
      <Label>Later, and answered</Label>
      <DecisionCard decisions={questions.slice(1)} defaultFolded />
      <DecisionCard decisions={questions.slice(0, 2)} defaultAnswers={{ round: { option: "end" }, note: { text: "Customers who used a coupon" } }} />
      <Label>With samples. The answer doesn't get through</Label>
      <DecisionCard decisions={[samples]} onAnswer={async () => { await wait(600); throw new Error("The agent stopped in the meantime. Start it again to answer."); }} />
      <Label>Loading, and far too long</Label>
      <DecisionCard decisions={[]} loading />
      <DecisionCard decisions={[long]} />
    </Stack>
  );
}
