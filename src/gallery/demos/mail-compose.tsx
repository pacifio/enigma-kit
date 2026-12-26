import { useEffect, useState } from "react";
import { MailCompose, type Mail, type MailContact } from "@/components/ui/mail-compose";
import type { ResponseStatus } from "@/components/ui/response-stream";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const contacts: MailContact[] = [
  { name: "Mara Lind", email: "mara@northwind.example" }, { name: "Jonas Weber", email: "jonas@northwind.example" }, { name: "Support team", email: "support@northwind.example" },
  { name: "Maren Holt", email: "maren.holt@fabrikam.example" }, { name: "Ada Okafor", email: "ada@fabrikam.example" },
];
const variables = ["first name", "order number", "amount"];
const body = `Hello {first name},

you paid a cent too much for order {order number}. A coupon was rounded twice, and that is fixed since today.

We are sending {amount} back to your card. It takes about five days, and there is nothing you need to do.

Sorry for the trouble,
Northwind support`;
const done: Mail = { to: ["customers@northwind.example"], subject: "One cent back for your order", body };
const writer = { id: "writer", name: "Writer", color: "var(--ds-agent-3)" };
const base = { agent: writer, contacts, variables, onSend: () => wait(600), onUndo: () => wait(400), onDraft: () => {} };

/** The agent writes the subject, then the text. Type anywhere, and it stops */
function Writing({ still }: { still?: boolean }) {
  const [mail, setMail] = useState<Mail>(still ? done : { ...done, subject: "", body: "" });
  const [status, setStatus] = useState<ResponseStatus>(still ? "done" : "streaming");
  useEffect(() => {
    if (status !== "streaming") return;
    let n = 0;
    const id = setInterval(() => {
      n += 4 + Math.floor(Math.random() * 14);
      const s = done.subject.length;
      setMail((m) => ({ ...m, subject: done.subject.slice(0, n), body: body.slice(0, Math.max(0, n - s)) }));
      if (n >= s + body.length) setStatus("done");
    }, 110);
    return () => clearInterval(id);
  }, [status]);
  return <MailCompose {...base} from="Northwind support" mail={mail} onChange={setMail} status={status} onStop={() => setStatus("stopped")} onDraft={() => { setMail((m) => ({ ...m, subject: "", body: "" })); setStatus("streaming"); }} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={560} gap={28}>
      <Writing still={still} />
      <div><Label>Being written</Label><MailCompose {...base} mail={{ ...done, body: body.slice(0, 122) }} status="streaming" onStop={() => {}} /></div>
      <div><Label>Nothing yet</Label><MailCompose {...base} /></div>
      <div><Label>Broke off. Sending it fails as well</Label><MailCompose {...base} defaultMail={{ ...done, body: body.slice(0, body.indexOf(" order {")) }} status="failed" error="The connection dropped. Everything so far is kept." onSend={() => wait(500).then(() => { throw new Error("The mail server didn't answer. Try again in a minute."); })} /></div>
      <div style={{ "--mail-height": "180px" } as object}>
        <Label>Far too many recipients, and a very long text</Label>
        <MailCompose {...base} onDraft={undefined} defaultMail={{ to: Array.from({ length: 24 }, (_, i) => `warehouse-${i + 1}@northwind.example`), subject: "Inventory on Sunday, and everything that has to be counted, closed and handed over before", body: `${body}\n\n${body}` }} />
      </div>
      <div><Label>On its way</Label><MailCompose {...base} loading /></div>
    </Stack>
  );
}
