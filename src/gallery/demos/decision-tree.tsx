import { useState } from "react";
import { DecisionTree, type TreeAnswer, type TreeDecision } from "@/components/ui/decision-tree";
import { Label, Stack } from "../kit";

const DUPES: TreeDecision = {
  id: "dupes", agent: "Billing agent", question: "Three customers pay for two subscriptions. What should I do?", detail: "They signed up twice while the checkout was down on Monday.",
  options: [
    { id: "cancel", title: "Cancel the newer ones", suggested: true, risk: "low", effects: ["Ends 3 subscriptions, can be undone", "Sends 3 emails"], followUp: { question: "What about the money they paid twice?", options: [
      { id: "credit", title: "Keep it as credit", suggested: true, risk: "low", effects: ["$147 toward the next invoices"] },
      { id: "back", title: "Pay it back", risk: "medium", effects: ["$147 back to 3 cards", "Can't be undone"] },
    ] } },
    { id: "both", title: "Cancel both", risk: "high", effects: ["3 customers lose access today", "Ends $294 a month"] },
    { id: "ask", title: "Ask the customers", effects: ["Sends 3 emails", "Waits for their answers"] },
  ],
};
const LONG: TreeDecision = {
  id: "long", agent: "Migrationsassistent", question: "Die Kundenstammdatensynchronisierung ist bei Datensatz 48,201 stehen geblieben. Which way do you want to go on, now that the maintenance window ends in twenty minutes?",
  options: [
    { id: "0", title: "Roll everything back and try again in the next maintenance window, with the two broken records taken out by hand before", effects: ["Every change since 10 PM is lost, including the addresses that the support team corrected in the meantime"], risk: "high" },
    ...Array.from({ length: 6 }, (_, i) => ({ id: `${i + 1}`, title: `Go on from batch ${i + 12}`, effects: [`Checks ${((i + 2) * 400).toLocaleString("en-US")} records again`], suggested: i === 5 })),
  ],
};
const DEPLOY: TreeDecision = { id: "deploy", agent: "Release agent", question: "The canary is slower than the old version. Go on?", options: [{ id: "stop", title: "Go back to the old version", suggested: true, effects: ["Takes 2 minutes"] }, { id: "go", title: "Release it anyway", risk: "high", effects: ["Pages load 300 ms later for everyone"] }] };

export default function Demo() {
  const [answer, setAnswer] = useState<TreeAnswer | null>({ path: ["cancel", "credit"] });
  return (
    <Stack gap={36} width={760}>
      <DecisionTree decision={DUPES} onChoose={() => new Promise((done) => setTimeout(done, 700))} />
      <Stack gap={8}><Label>Chosen, with a follow-up</Label><DecisionTree decision={DUPES} answer={answer} onChoose={setAnswer} /></Stack>
      <Stack gap={8}><Label>Answered in own words</Label><DecisionTree decision={DEPLOY} answer={{ text: "Keep it at 5% of the traffic until tomorrow, then ask me again" }} /></Stack>
      <Stack gap={8}><Label>Long texts, too many ways, and sending fails</Label><DecisionTree decision={LONG} onChoose={() => Promise.reject(new Error("The database is locked. Try again in a minute."))} /></Stack>
      <Stack gap={8}><Label>One way</Label><DecisionTree decision={{ id: "one", question: "The key for the mail service has expired. Renew it?", options: [{ id: "renew", title: "Renew it for a year", effects: ["Costs nothing"] }], ownWords: false }} /></Stack>
      <Stack gap={8}><Label>Loading</Label><DecisionTree loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><DecisionTree /></Stack>
    </Stack>
  );
}
