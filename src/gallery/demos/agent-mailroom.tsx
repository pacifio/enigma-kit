import { useEffect, useState } from "react";
import { BubbleChatIcon, Mail01Icon, Ticket01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMailroom, type MailroomMail, type MailroomTeam } from "@/components/ui/agent-mailroom";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack } from "../kit";

const NOW = 1_760_000_000_000;
const min = (m: number) => NOW - m * 60_000;
const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const chat = { source: "Chat", icon: icon(BubbleChatIcon) };
const ticket = { source: "Tickets", icon: icon(Ticket01Icon) };
const post = { source: "Mail", icon: icon(Mail01Icon) };

const TEAMS: MailroomTeam[] = [
  { id: "billing", name: "Billing", count: 9, agents: [{ id: "refunds", name: "Refunds" }, { id: "invoices", name: "Invoices" }] },
  { id: "support", name: "Support", count: 14, agents: [{ id: "access", name: "Account access" }, { id: "bugs", name: "Bug triage" }] },
  { id: "sales", name: "Sales", count: 3, agents: [{ id: "quotes", name: "Quotes" }] },
];
const MAIL: MailroomMail[] = [
  { id: "m1", from: "Lena Park", subject: "Charged twice for March", ...post, at: min(22), state: "routed", to: "refunds", why: "Asks for money back", body: "Hello, my card was charged twice on March 3rd, both times for the same plan. Could you send one of them back?" },
  { id: "m2", from: "Tomás Ruiz", subject: "Reset link never arrives", ...chat, at: min(18), state: "routed", to: "access", why: "Can't sign in", body: "I asked for a new password three times now and nothing comes, not even in spam." },
  { id: "m3", from: "Ola Brandt", subject: "Tax number on the invoice", ...ticket, at: min(15), state: "routed", to: "invoices", why: "Changes an invoice" },
  { id: "m4", from: "Kim Adler", subject: "Price for 80 seats", ...post, at: min(11), state: "routed", to: "quotes", why: "Asks for an offer" },
  { id: "m5", from: "Dana Okafor", subject: "Coupon took a cent too much", ...chat, at: min(9), state: "unsure", guesses: ["support", "billing"], why: "A bug, or a refund of one cent?", body: "Not a big deal, but the total was 41.61 and not 41.60 with the coupon. Is that a mistake?" },
  { id: "m6", from: "Rui Costa", subject: "Pause the plan instead of cancelling", ...post, at: min(6), state: "unsure", guesses: ["billing", "sales"], why: "Nobody has had this one before", body: "We are closed over the winter. Can we pause for three months and keep our data?" },
  { id: "m7", from: "Ines Vogt", subject: "Export stops at 1,000 rows", ...ticket, at: min(2), state: "reading" },
  { id: "m8", from: "Sam Hale", subject: "Discount for schools?", ...post, at: min(1), state: "new" },
  { id: "m9", from: "Mia Lang", subject: "The app is blank after signing in", ...chat, at: min(0), state: "new" },
];
const SUBJECTS = ["Invoice is missing", "Can't sign in", "Price for a second team", "Charged after cancelling", "Search finds nothing", "New card number"];
const GOES = ["invoices", "access", "quotes", "refunds", "bugs", "billing"];
const burst = (n: number, state: MailroomMail["state"], from = 0): MailroomMail[] => Array.from({ length: n }, (_, i) => ({ id: `b${from + i}`, from: `Customer ${from + i + 1}`, subject: SUBJECTS[i % 6], ...post, at: min(0), state, to: state === "routed" ? GOES[i % 6] : undefined }));
const wait = () => new Promise((done) => setTimeout(done, 600));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={40} width={760}>
      <Live still={still} />
      <Stack gap={8}><Label>The dispatcher rests. Too many wait, and sending fails</Label>
        <AgentMailroom now={NOW} mail={[...MAIL.slice(0, 4), ...Array.from({ length: 6 }, (_, i): MailroomMail => ({ ...MAIL[4 + (i % 2)], id: `u${i}` })), ...burst(17, "new")]} teams={TEAMS} dispatcher={{ id: "dispatcher", name: "Dispatcher", status: "paused" }} limit={2} onSend={() => Promise.reject(new Error("Billing doesn't take anything right now. Try again in a few minutes."))} />
      </Stack>
      <Stack gap={8}><Label>One, and long names</Label>
        <AgentMailroom now={NOW} mail={[{ id: "x", from: "Bundesverband der Verbraucherzentralen", subject: "Rückfrage zur Datenschutzgrundverordnung in den Vertragsunterlagen", at: min(3), state: "unsure", guesses: ["legal", "de"], why: "It is about a contract, but written like a complaint about how data is stored" }]} teams={[{ id: "legal", name: "Rechtsabteilung und Verträge" }, { id: "de", name: "Kundenbetreuung" }]} onSend={wait} />
      </Stack>
      <Stack gap={8}><Label>Too many teams for columns</Label>
        <AgentMailroom now={NOW} mail={MAIL.slice(1, 7)} teams={[...TEAMS, ...["Legal", "Press", "Hiring", "Partners"].map((name) => ({ id: name, name }))]} limit={2} onSend={wait} />
      </Stack>
      <Stack gap={8}><Label>Loading</Label><AgentMailroom mail={[]} teams={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentMailroom mail={[]} teams={TEAMS.map(({ count: _, ...t }) => t)} /></Stack>
    </Stack>
  );
}

function Live({ still }: { still?: boolean }) {
  const [mail, setMail] = useState(MAIL);
  const [count, setCount] = useState(0);
  // The dispatcher: takes the oldest, then knows where it goes
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setMail((all) => {
      const at = all.findIndex((m) => m.state === "reading");
      const i = at >= 0 ? at : all.findIndex((m) => m.state === "new");
      if (i < 0) return all;
      return all.map((m, j) => (j !== i ? m : at < 0 ? { ...m, state: "reading" } : m.id === "m8" ? { ...m, state: "unsure", guesses: ["sales", "billing"], why: "A new customer, or a plan they have?" } : { ...m, state: "routed", to: m.id === "m9" || m.id === "m7" ? "bugs" : "access" }));
    }), 2_400);
    return () => clearInterval(id);
  }, [still]);
  const send = async (id: string, to: string) => {
    await wait();
    setMail((all) => all.map((m) => (m.id === id ? { ...m, state: "routed", to } : m)));
  };
  return (
    <Stack gap={16}>
      <AgentMailroom title="Support mailroom" now={NOW} mail={mail} teams={TEAMS} onSend={send} />
      <Row><Button size="sm" variant="secondary" onClick={() => { setMail([...mail, ...burst(20, "routed", count)]); setCount(count + 20); }}>20 at once</Button></Row>
    </Stack>
  );
}
