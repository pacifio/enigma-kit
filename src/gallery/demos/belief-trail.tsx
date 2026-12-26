import { useEffect, useState } from "react";
import { BeliefTrail, type BeliefSource } from "@/components/ui/belief-trail";
import { Button } from "@/components/ui/button-clean";
import { Row, Stack, Text } from "../kit";
import { agents } from "../sample-run";

const Page = () => <svg width={14} height={14} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" aria-hidden="true"><path d="M3 1.5h5l3 3v8H3zM8 1.5v3h3" /></svg>;
const all: BeliefSource[] = [
  { id: "terms", title: "Terms of the old plan", from: "Contracts", note: "Either side can end it with 60 days' notice", belief: 68, icon: <Page />, href: "#terms" },
  { id: "tickets", title: "Tickets that mention the old plan", from: "Support", note: "212 customers still ask for it", belief: 61, icon: <Page /> },
  { id: "invoices", title: "Invoices of the last year", from: "Billing", note: "It costs more than it brings in", belief: 74, icon: <Page /> },
  { id: "memo", title: "Memo of the law firm on price changes in running contracts", from: "Legal", note: "41 contracts promise the price until June", belief: 31, icon: <Page />, href: "#memo" },
  { id: "list", title: "List of the 41 contracts", from: "Sales", note: "38 of them were never renewed", belief: 46, icon: <Page /> },
  { id: "call", title: "Notes from the call with sales", from: "Meetings", note: "The other three have to be asked first", belief: 18, icon: <Page /> },
];
const many: BeliefSource[] = Array.from({ length: 34 }, (_, i) => ({ id: `s${i}`, title: i === 7 ? "Rechtsschutzversicherungsgesellschaften und ihre Fristen bei Beitragsanpassungen" : `Customer interview ${i + 1}`, from: "Research", belief: Math.round(50 + 34 * Math.sin(i / 5) * (i > 6 ? 1 : -0.3) + (i % 3)) }));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(still ? 7 : 0);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still || step >= 7) return;
    const id = setTimeout(() => setStep((s) => s + 1), 1600);
    return () => clearTimeout(id);
  }, [still, step]);
  const reading = all.slice(0, Math.min(6, step + 1)).map((s, i) => (i < step ? s : { ...s, belief: undefined }));
  return (
    <Stack width={720}>
      <BeliefTrail question="Can we end the old plan on January 1?" sources={reading} expected={6} agent={agents[1]} />
      {!still && <Row><Button size="sm" variant="secondary" onClick={() => setStep(0)}>Read again</Button><Text muted>A verdict lands when all six are read.</Text></Row>}
      <BeliefTrail question="Is the cent missing because of the coupon?" sources={all.slice(0, 4).map((s, i) => (i === 3 ? { ...s, title: "src/cart/total.ts", belief: undefined } : { ...s, title: ["Bug report", "Orders with a coupon", "Orders without one"][i], from: undefined, note: ["A coupon was used", "All 48 are a cent off", "None is off"][i], belief: [58, 81, 93][i] }))} expected={6} agent={agents[1]} />
      <BeliefTrail question="Do customers want a yearly plan?" sources={many} agent={agents[4]} />
      <BeliefTrail question="Is the address in the order the one on the contract?" sources={[{ id: "a", title: "Contract 4821", belief: 97 }]} agent={agents[1]} />
      <BeliefTrail question="Did the outage start before the release?" sources={all.slice(0, 2).map((s, i) => ({ ...s, title: ["Status page", "Release log"][i], from: undefined, note: undefined, belief: [44, 52][i] }))} expected={5} status="stopped" agent={agents[3]} />
      <BeliefTrail question="Is the supplier insured?" sources={[]} agent={agents[1]} />
      <BeliefTrail question="Was the invoice paid twice?" sources={[]} loading />
      <BeliefTrail question="May we store the calls?" sources={failed ? [] : all.slice(0, 2)} error={failed ? "The sources couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
    </Stack>
  );
}
